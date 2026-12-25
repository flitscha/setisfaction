package app.setisfaction.steps;

import android.app.job.JobParameters;
import android.app.job.JobService;

public class SyncJob extends JobService {
    @Override
    public boolean onStartJob(JobParameters params) {
        new Thread(() -> {
            StepSync.run(getApplicationContext());
            // No retry on failure: the next hourly run re-sends the whole week.
            jobFinished(params, false);
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        // Cut off halfway, for example because the connection dropped.
        return true;
    }
}
