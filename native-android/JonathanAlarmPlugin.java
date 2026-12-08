package com.srujan.jonathan;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Calendar;
import java.util.Map;
import org.json.JSONObject;

@CapacitorPlugin(name = "JonathanAlarm")
public class JonathanAlarmPlugin extends Plugin {

    public static final String PREFS_NAME = "jonathan_native_alarms_v4";
    private static JonathanAlarmPlugin activeInstance;
    private static JSObject pendingTrigger;

    @Override
    public void load() {
        super.load();
        activeInstance = this;
    }

    @PluginMethod
    public void schedule(PluginCall call) {
        String id = call.getString("id");
        String time = call.getString("time"); // HH:mm
        String mode = call.getString("mode", "alarm");
        String label = call.getString("label", "Jonathan Alarm");

        if (id == null || time == null || !time.contains(":")) {
            call.reject("Missing valid id or time (HH:mm)");
            return;
        }

        try {
            Context ctx = getContext();
            saveAlarmRecord(ctx, id, time, mode, label);
            long triggerAt = scheduleAlarmInternal(ctx, id, time, mode, label, false);

            JSObject ret = new JSObject();
            ret.put("scheduled", true);
            ret.put("id", id);
            ret.put("triggerAtMillis", triggerAt);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to schedule alarm: " + e.getMessage());
        }
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        String id = call.getString("id");
        if (id == null) {
            call.reject("Missing id");
            return;
        }
        Context ctx = getContext();
        cancelAlarmInternal(ctx, id);
        removeAlarmRecord(ctx, id);

        JSObject ret = new JSObject();
        ret.put("cancelled", true);
        ret.put("id", id);
        call.resolve(ret);
    }

    @PluginMethod
    public void startRinging(PluginCall call) {
        String id = call.getString("id", "test_alarm");
        String mode = call.getString("mode", "alarm");
        String label = call.getString("label", "Wake-Up Alarm");
        JonathanAlarmService.start(getContext(), id, mode, label);
        JSObject ret = new JSObject();
        ret.put("started", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void stopRinging(PluginCall call) {
        JonathanAlarmService.stop(getContext());
        JSObject ret = new JSObject();
        ret.put("stopped", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void checkPendingTrigger(PluginCall call) {
        if (pendingTrigger != null) {
            JSObject out = pendingTrigger;
            pendingTrigger = null;
            call.resolve(out);
        } else {
            call.resolve(new JSObject());
        }
    }

    public static void handleAlarmIntent(Intent intent) {
        if (intent == null || !intent.hasExtra(AlarmReceiver.EXTRA_ALARM_ID)) {
            return;
        }
        String id = intent.getStringExtra(AlarmReceiver.EXTRA_ALARM_ID);
        String mode = intent.getStringExtra(AlarmReceiver.EXTRA_ALARM_MODE);
        String label = intent.getStringExtra(AlarmReceiver.EXTRA_ALARM_LABEL);
        if (mode == null) mode = "alarm";

        intent.removeExtra(AlarmReceiver.EXTRA_ALARM_ID);

        JSObject payload = new JSObject();
        payload.put("id", id);
        payload.put("mode", mode);
        payload.put("label", label != null ? label : "Jonathan");
        payload.put("fromNative", true);
        if ("slot".equals(mode)) {
            payload.put("slotId", id);
        } else {
            payload.put("alarmId", id);
        }

        pendingTrigger = payload;
        if (activeInstance != null) {
            activeInstance.notifyListeners("alarmTriggered", payload, true);
        }
    }

    public static long scheduleAlarmInternal(
        Context ctx,
        String id,
        String timeHHMM,
        String mode,
        String label,
        boolean forceTomorrow
    ) {
        String[] parts = timeHHMM.split(":");
        int hour = Integer.parseInt(parts[0].trim());
        int minute = Integer.parseInt(parts[1].trim());

        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, hour);
        cal.set(Calendar.MINUTE, minute);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);

        if (forceTomorrow || cal.getTimeInMillis() <= System.currentTimeMillis() + 1000L) {
            cal.add(Calendar.DAY_OF_YEAR, 1);
        }

        long triggerAt = cal.getTimeInMillis();
        int requestCode = id.hashCode();

        Intent receiverIntent = new Intent(ctx, AlarmReceiver.class);
        receiverIntent.putExtra(AlarmReceiver.EXTRA_ALARM_ID, id);
        receiverIntent.putExtra(AlarmReceiver.EXTRA_ALARM_TIME, timeHHMM);
        receiverIntent.putExtra(AlarmReceiver.EXTRA_ALARM_MODE, mode);
        receiverIntent.putExtra(AlarmReceiver.EXTRA_ALARM_LABEL, label);

        PendingIntent alarmPi = PendingIntent.getBroadcast(
            ctx,
            requestCode,
            receiverIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return triggerAt;

        try {
            boolean canExact = true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                canExact = am.canScheduleExactAlarms();
            }

            if (canExact) {
                Intent showIntent = new Intent(ctx, MainActivity.class);
                PendingIntent showPi = PendingIntent.getActivity(
                    ctx,
                    requestCode + 1,
                    showIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                AlarmManager.AlarmClockInfo clockInfo = new AlarmManager.AlarmClockInfo(triggerAt, showPi);
                am.setAlarmClock(clockInfo, alarmPi);
            } else {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, alarmPi);
            }
        } catch (SecurityException se) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, alarmPi);
        }

        return triggerAt;
    }

    public static void cancelAlarmInternal(Context ctx, String id) {
        Intent receiverIntent = new Intent(ctx, AlarmReceiver.class);
        PendingIntent pi = PendingIntent.getBroadcast(
            ctx,
            id.hashCode(),
            receiverIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am != null) {
            am.cancel(pi);
        }
    }

    public static void saveAlarmRecord(Context ctx, String id, String time, String mode, String label) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("id", id);
            obj.put("time", time);
            obj.put("mode", mode);
            obj.put("label", label);
            SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().putString(id, obj.toString()).apply();
        } catch (Exception ignored) {}
    }

    public static void removeAlarmRecord(Context ctx, String id) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().remove(id).apply();
    }

    public static void rescheduleAll(Context ctx) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        Map<String, ?> all = prefs.getAll();
        for (Object val : all.values()) {
            if (!(val instanceof String)) continue;
            try {
                JSONObject obj = new JSONObject((String) val);
                scheduleAlarmInternal(
                    ctx,
                    obj.getString("id"),
                    obj.getString("time"),
                    obj.optString("mode", "alarm"),
                    obj.optString("label", "Jonathan"),
                    false
                );
            } catch (Exception ignored) {}
        }
    }
}
