package com.srujan.jonathan;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;

public class AlarmReceiver extends BroadcastReceiver {

    public static final String EXTRA_ALARM_ID = "jonathan_alarm_id";
    public static final String EXTRA_ALARM_TIME = "jonathan_alarm_time";
    public static final String EXTRA_ALARM_MODE = "jonathan_alarm_mode";
    public static final String EXTRA_ALARM_LABEL = "jonathan_alarm_label";
    private static final String CHANNEL_ID = "jonathan_alarm_channel_v4";

    @Override
    public void onReceive(Context context, Intent intent) {
        String id = intent.getStringExtra(EXTRA_ALARM_ID);
        String time = intent.getStringExtra(EXTRA_ALARM_TIME);
        String mode = intent.getStringExtra(EXTRA_ALARM_MODE);
        String label = intent.getStringExtra(EXTRA_ALARM_LABEL);

        if (id == null) id = "alarm_" + System.currentTimeMillis();
        if (mode == null) mode = "alarm";
        if (label == null || label.isEmpty()) {
            label = "slot".equals(mode) ? "Schedule Slot Reminder" : "Wake-Up Alarm";
        }

        // Briefly wake CPU/screen so the full-screen intent displays reliably
        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            PowerManager.WakeLock wl = pm.newWakeLock(
                PowerManager.PARTIAL_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP,
                "Jonathan:AlarmWakeLock"
            );
            wl.acquire(15_000L);
        }

        // Reschedule automatically for the next day (daily alarms & routine slots)
        if (time != null && time.contains(":")) {
            JonathanAlarmPlugin.scheduleAlarmInternal(context, id, time, mode, label, true);
        }

        createAlarmChannel(context);

        Intent fullScreenIntent = new Intent(context, MainActivity.class);
        fullScreenIntent.setFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK |
            Intent.FLAG_ACTIVITY_CLEAR_TOP |
            Intent.FLAG_ACTIVITY_SINGLE_TOP
        );
        fullScreenIntent.putExtra(EXTRA_ALARM_ID, id);
        fullScreenIntent.putExtra(EXTRA_ALARM_MODE, mode);
        fullScreenIntent.putExtra(EXTRA_ALARM_LABEL, label);

        int reqCode = Math.abs(id.hashCode());
        PendingIntent fullScreenPi = PendingIntent.getActivity(
            context,
            reqCode,
            fullScreenIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        String title = "slot".equals(mode) ? "Jonathan Schedule Slot" : "Jonathan Wake-Up Alarm";

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(title)
            .setContentText(label)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setFullScreenIntent(fullScreenPi, true)
            .setContentIntent(fullScreenPi);

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.notify(reqCode, builder.build());
        }
    }

    private void createAlarmChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || nm.getNotificationChannel(CHANNEL_ID) != null) return;

        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "Jonathan Alarms & Slot Reminders",
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription("Exact wake-up alarms and full-screen schedule reminders");
        channel.enableVibration(true);
        channel.setBypassDnd(true);
        channel.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);

        Uri alarmSound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        channel.setSound(alarmSound, attrs);

        nm.createNotificationChannel(channel);
    }
}
