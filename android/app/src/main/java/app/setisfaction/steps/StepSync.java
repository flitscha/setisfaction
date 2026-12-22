package app.setisfaction.steps;

import android.Manifest;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import com.google.android.gms.common.ConnectionResult;
import com.google.android.gms.common.GoogleApiAvailability;
import com.google.android.gms.fitness.FitnessLocal;
import com.google.android.gms.fitness.LocalRecordingClient;
import com.google.android.gms.fitness.data.LocalBucket;
import com.google.android.gms.fitness.data.LocalDataPoint;
import com.google.android.gms.fitness.data.LocalDataSet;
import com.google.android.gms.fitness.data.LocalDataType;
import com.google.android.gms.fitness.data.LocalField;
import com.google.android.gms.fitness.request.LocalDataReadRequest;
import com.google.android.gms.tasks.Tasks;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.Collections;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.TimeUnit;

/**
 * Reads the step history Google Play services records on the phone (no Google
 * account, no constantly running service) and sends the daily totals to
 * Setisfaction.
 */
final class StepSync {
    enum Status { OK, NOT_PAIRED, NO_PERMISSION, NO_PLAY_SERVICES, UNAUTHORIZED, FAILED }

    static final class Result {
        final Status status;
        final int stepsToday;
        final String detail;

        Result(Status status, int stepsToday, String detail) {
            this.status = status;
            this.stepsToday = stepsToday;
            this.detail = detail;
        }
    }

    private static final String ENDPOINT = "https://setisfaction.vercel.app/api/steps";
    private static final String PREFS = "steps";
    private static final String TOKEN = "token";
    // Re-sending recent days fills the gaps left while the phone was offline.
    // Play services keeps ten days.
    private static final int DAYS = 7;
    private static final int JOB_ID = 1;

    private StepSync() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static void savePairing(Context context, String token) {
        prefs(context).edit().putString(TOKEN, token).apply();
    }

    static boolean hasPermission(Context context) {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
                || context.checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION)
                        == PackageManager.PERMISSION_GRANTED;
    }

    static void schedule(Context context) {
        JobScheduler scheduler = context.getSystemService(JobScheduler.class);
        // Scheduling again would restart the hour each time the app is opened.
        if (scheduler.getPendingJob(JOB_ID) != null) return;
        scheduler.schedule(new JobInfo.Builder(JOB_ID, new ComponentName(context, SyncJob.class))
                .setPeriodic(TimeUnit.HOURS.toMillis(1))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true)
                .build());
    }

    /** Blocking, so never call this on the main thread. */
    static Result run(Context context) {
        String token = prefs(context).getString(TOKEN, null);
        if (token == null) return new Result(Status.NOT_PAIRED, 0, null);
        if (!hasPermission(context)) return new Result(Status.NO_PERMISSION, 0, null);
        int available = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(
                context, LocalRecordingClient.LOCAL_RECORDING_CLIENT_MIN_VERSION_CODE);

        try {
            if (available != ConnectionResult.SUCCESS) {
                // An empty report only checks the token, so a broken connection
                // shows up now rather than after updating Play services.
                boolean unauthorized = send(token, Collections.emptyMap()) == 401;
                return new Result(unauthorized ? Status.UNAUTHORIZED : Status.NO_PLAY_SERVICES, 0, null);
            }
            Map<LocalDate, Integer> steps = readSteps(context);
            int code = send(token, steps);
            Integer today = steps.get(LocalDate.now());
            if (code == 200) return new Result(Status.OK, today == null ? 0 : today, null);
            if (code == 401) return new Result(Status.UNAUTHORIZED, 0, null);
            return new Result(Status.FAILED, 0, "HTTP " + code);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return new Result(Status.FAILED, 0, "interrupted");
        } catch (Exception e) {
            return new Result(Status.FAILED, 0, String.valueOf(e.getMessage()));
        }
    }

    private static Map<LocalDate, Integer> readSteps(Context context) throws Exception {
        LocalRecordingClient client = FitnessLocal.getLocalRecordingClient(context);
        // Harmless when already subscribed, and repairs a lost subscription.
        Tasks.await(client.subscribe(LocalDataType.TYPE_STEP_COUNT_DELTA), 30, TimeUnit.SECONDS);

        ZoneId zone = ZoneId.systemDefault();
        ZonedDateTime now = ZonedDateTime.now(zone);
        ZonedDateTime start = now.toLocalDate().minusDays(DAYS - 1).atStartOfDay(zone);
        // Hourly buckets summed per local date, because a fixed 24 hours would
        // drift off midnight when the clocks change.
        LocalDataReadRequest request = new LocalDataReadRequest.Builder()
                .aggregate(LocalDataType.TYPE_STEP_COUNT_DELTA)
                .bucketByTime(1, TimeUnit.HOURS)
                .setTimeRange(start.toEpochSecond(), now.toEpochSecond(), TimeUnit.SECONDS)
                .build();

        Map<LocalDate, Integer> steps = new TreeMap<>();
        // Always report today, even with no steps yet: that's what tells
        // Setisfaction that counting works.
        steps.put(now.toLocalDate(), 0);
        for (LocalBucket bucket : Tasks.await(client.readData(request), 30, TimeUnit.SECONDS).getBuckets()) {
            LocalDate day = Instant.ofEpochSecond(bucket.getStartTime(TimeUnit.SECONDS)).atZone(zone).toLocalDate();
            for (LocalDataSet dataSet : bucket.getDataSets()) {
                for (LocalDataPoint point : dataSet.getDataPoints()) {
                    steps.merge(day, point.getValue(LocalField.FIELD_STEPS).asInt(), Integer::sum);
                }
            }
        }
        return steps;
    }

    private static int send(String token, Map<LocalDate, Integer> steps) throws Exception {
        JSONArray days = new JSONArray();
        for (Map.Entry<LocalDate, Integer> entry : steps.entrySet()) {
            days.put(new JSONObject().put("day", entry.getKey().toString()).put("steps", entry.getValue()));
        }
        byte[] body = new JSONObject().put("days", days).toString().getBytes(StandardCharsets.UTF_8);

        HttpURLConnection connection = (HttpURLConnection) new URL(ENDPOINT).openConnection();
        try {
            connection.setConnectTimeout(15_000);
            connection.setReadTimeout(30_000);
            connection.setInstanceFollowRedirects(false);
            connection.setRequestMethod("POST");
            connection.setRequestProperty("Authorization", "Bearer " + token);
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setDoOutput(true);
            try (OutputStream out = connection.getOutputStream()) {
                out.write(body);
            }
            return connection.getResponseCode();
        } catch (IOException e) {
            throw new IOException("no connection", e);
        } finally {
            connection.disconnect();
        }
    }
}
