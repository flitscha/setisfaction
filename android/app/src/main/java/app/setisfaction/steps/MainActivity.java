package app.setisfaction.steps;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.time.LocalTime;
import java.time.format.DateTimeFormatter;

public class MainActivity extends Activity {
    private TextView status;
    private Button button;
    private Button batteryButton;
    private boolean askedForPermission;
    private boolean askedForBattery;
    // Opened by the web app's sync button: go back there once it's done.
    private boolean returnAfterSync;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        int padding = Math.round(24 * getResources().getDisplayMetrics().density);
        status = new TextView(this);
        status.setTextSize(18);
        status.setGravity(Gravity.CENTER);
        status.setPadding(0, 0, 0, padding);
        button = new Button(this);
        batteryButton = new Button(this);
        batteryButton.setText(R.string.allow_background);
        batteryButton.setVisibility(View.GONE);
        batteryButton.setOnClickListener(v -> askForBattery());

        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        layout.setPadding(padding, padding, padding, padding);
        layout.addView(status);
        layout.addView(button);
        layout.addView(batteryButton);
        setContentView(layout);

        // Not again after a rotation: the intent is still the same one then.
        if (savedInstanceState == null) handleLink(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleLink(intent);
    }

    // Also runs after the permission dialog closes.
    @Override
    protected void onResume() {
        super.onResume();
        sync();
    }

    // Any web page can open this link, so ask before sending steps anywhere.
    // Without a token it only syncs to where the steps already go.
    private void handleLink(Intent intent) {
        returnAfterSync = false;
        Uri uri = intent.getData();
        if (uri == null || !uri.isHierarchical()) return;
        returnAfterSync = uri.getQueryParameter("sync") != null;
        String token = uri.getQueryParameter("token");
        if (token == null || !token.matches("[A-Za-z0-9_-]{43}")) return;

        new AlertDialog.Builder(this)
                .setMessage(R.string.pair_question)
                .setPositiveButton(R.string.connect, (dialog, which) -> {
                    StepSync.savePairing(this, token);
                    sync();
                })
                .setNegativeButton(R.string.cancel, null)
                .show();
    }

    private void sync() {
        status.setText(R.string.syncing);
        button.setEnabled(false);
        new Thread(() -> {
            StepSync.Result result = StepSync.run(getApplicationContext());
            runOnUiThread(() -> show(result));
        }).start();
    }

    private void show(StepSync.Result result) {
        if (isDestroyed()) return;
        button.setEnabled(true);
        button.setText(R.string.sync_now);
        button.setOnClickListener(v -> sync());

        boolean goBack = returnAfterSync && result.status == StepSync.Status.OK;
        returnAfterSync = false;
        if (goBack) {
            StepSync.schedule(this);
            Toast.makeText(this, getString(R.string.sent, result.stepsToday), Toast.LENGTH_SHORT).show();
            finish();
            return;
        }

        switch (result.status) {
            case OK:
                StepSync.schedule(this);
                String time = LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm"));
                status.setText(getString(R.string.synced, result.stepsToday, time));
                showBatteryState();
                break;
            case NOT_PAIRED:
                status.setText(R.string.not_paired);
                break;
            case NO_PERMISSION:
                status.setText(R.string.no_permission);
                button.setText(R.string.allow);
                button.setOnClickListener(v -> askForPermission());
                if (!askedForPermission) askForPermission();
                break;
            case NO_PLAY_SERVICES:
                status.setText(R.string.no_play_services);
                break;
            case UNAUTHORIZED:
                status.setText(R.string.unauthorized);
                break;
            case FAILED:
                StepSync.schedule(this);
                status.setText(getString(R.string.failed, result.detail));
                break;
        }
    }

    private void showBatteryState() {
        PowerManager power = getSystemService(PowerManager.class);
        boolean restricted = !power.isIgnoringBatteryOptimizations(getPackageName());
        batteryButton.setVisibility(restricted ? View.VISIBLE : View.GONE);
        if (!restricted) return;
        status.append("\n\n" + getString(R.string.background_restricted));
        if (!askedForBattery) askForBattery();
    }

    // The system's own dialog: one tap on "Allow". Coming back runs onResume.
    private void askForBattery() {
        askedForBattery = true;
        try {
            startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    Uri.fromParts("package", getPackageName(), null)));
        } catch (ActivityNotFoundException e) {
            startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.fromParts("package", getPackageName(), null)));
        }
    }

    private void askForPermission() {
        // Android stops showing the dialog after it was declined twice; from
        // then on only the system settings can grant it.
        if (askedForPermission
                && !shouldShowRequestPermissionRationale(Manifest.permission.ACTIVITY_RECOGNITION)) {
            startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.fromParts("package", getPackageName(), null)));
            return;
        }
        askedForPermission = true;
        requestPermissions(new String[] {Manifest.permission.ACTIVITY_RECOGNITION}, 1);
    }
}
