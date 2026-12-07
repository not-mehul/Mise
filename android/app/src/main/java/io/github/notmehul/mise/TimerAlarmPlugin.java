package io.github.notmehul.mise;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Map;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Kitchen timers that ring like an alarm (src/platform/notify.ts): at the
 * moment a timer ends, AlarmManager wakes TimerAlarmReceiver, which posts a
 * notification on the alarm sound stream that keeps ringing until Stop is
 * pressed, the timer is cleared in Mise, or the notification is opened.
 * Opening it brings Mise back to cooking mode at the step that set it,
 * through the "opened" event.
 *
 * Each alarm is also kept in SharedPreferences until it rings or is
 * cancelled, because a restart of the phone clears AlarmManager:
 * TimerBootReceiver sets them again from there.
 */
@CapacitorPlugin(name = "TimerAlarm")
public class TimerAlarmPlugin extends Plugin {

    static final String CHANNEL = "timer-alarms";
    /** The channel Local Notifications rang timers on before this plugin. */
    static final String OLD_CHANNEL = "timers";

    static final String EXTRA_ID = "io.github.notmehul.mise.TIMER_ID";
    static final String EXTRA_TITLE = "io.github.notmehul.mise.TIMER_TITLE";
    static final String EXTRA_BODY = "io.github.notmehul.mise.TIMER_BODY";
    static final String EXTRA_RECIPE = "io.github.notmehul.mise.TIMER_RECIPE";
    static final String EXTRA_STEP = "io.github.notmehul.mise.TIMER_STEP";
    static final String EXTRA_STOP_LABEL = "io.github.notmehul.mise.TIMER_STOP_LABEL";
    /** Where alarms still to ring are kept, by id, so a restart can set them again. */
    static final String PREFS = "timer-alarms";
    /** An alarm that should have rung longer ago than this, while the phone was off, is let go. */
    static final long LATE_LIMIT_MS = 3_600_000L;
    /** Marks a launch intent as read, like ShareIntakePlugin.READ. */
    static final String READ = "io.github.notmehul.mise.TIMER_READ";

    private JSObject pending;

    @Override
    public void load() {
        Intent intent = getActivity().getIntent();
        if (intent == null || intent.getBooleanExtra(READ, false) || !intent.hasExtra(EXTRA_RECIPE)) return;
        intent.putExtra(READ, true);
        pending = opened(intent);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (intent == null || !intent.hasExtra(EXTRA_RECIPE)) return;
        JSObject event = opened(intent);
        if (hasListeners("opened")) notifyListeners("opened", event);
        else pending = event;
    }

    private JSObject opened(Intent intent) {
        int id = intent.getIntExtra(EXTRA_ID, 0);
        // Opening it is answering it: the ringing stops.
        manager(getContext()).cancel(id);
        JSObject event = new JSObject();
        event.put("id", id);
        event.put("recipeId", intent.getStringExtra(EXTRA_RECIPE));
        event.put("stepId", intent.getStringExtra(EXTRA_STEP));
        return event;
    }

    /** The timer that opened Mise, if one did and nothing has read it yet. */
    @PluginMethod
    public void getPending(PluginCall call) {
        JSObject result = new JSObject();
        if (pending != null) result.put("opened", pending);
        pending = null;
        call.resolve(result);
    }

    /** Creates the alarm channel, in the person's language. */
    @PluginMethod
    public void prepare(PluginCall call) {
        ensureChannel(getContext(), call.getString("name", "Timers"), call.getString("description", ""));
        call.resolve();
    }

    @PluginMethod
    public void schedule(PluginCall call) {
        Integer id = call.getInt("id");
        Long at = call.getLong("at");
        String recipeId = call.getString("recipeId");
        if (id == null || at == null || recipeId == null) {
            call.reject("id, at and recipeId are needed");
            return;
        }
        arm(
            getContext(),
            id,
            at,
            call.getString("title", "Mise"),
            call.getString("body", ""),
            recipeId,
            call.getString("stepId", ""),
            call.getString("stopLabel", "Stop")
        );
        call.resolve();
    }

    /** Stops a timer's alarm: the pending one, and the ringing if it has started. */
    @PluginMethod
    public void cancel(PluginCall call) {
        Integer id = call.getInt("id");
        if (id == null) {
            call.reject("id is needed");
            return;
        }
        cancel(getContext(), id);
        call.resolve();
    }

    /** The broadcast that rings timer `id`. */
    static Intent ringIntent(Context context, int id, String title, String body, String recipeId, String stepId, String stopLabel) {
        return new Intent(context, TimerAlarmReceiver.class)
            .setAction(TimerAlarmReceiver.ACTION_RING)
            .putExtra(EXTRA_ID, id)
            .putExtra(EXTRA_TITLE, title)
            .putExtra(EXTRA_BODY, body)
            .putExtra(EXTRA_RECIPE, recipeId)
            .putExtra(EXTRA_STEP, stepId)
            .putExtra(EXTRA_STOP_LABEL, stopLabel);
    }

    /** Sets timer `id` to ring at `at`, and keeps it so a restart can set it again. */
    static void arm(Context context, int id, long at, String title, String body, String recipeId, String stepId, String stopLabel) {
        Intent ring = ringIntent(context, id, title, body, recipeId, stepId, stopLabel);
        PendingIntent operation = PendingIntent.getBroadcast(context, id, ring, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) {
            alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, operation);
        } else {
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, operation);
        }
        JSONObject kept = new JSONObject();
        try {
            kept.put("at", at);
            kept.put("title", title);
            kept.put("body", body);
            kept.put("recipeId", recipeId);
            kept.put("stepId", stepId);
            kept.put("stopLabel", stopLabel);
        } catch (JSONException ignored) {
            // Plain strings and a number: put never fails.
        }
        prefs(context).edit().putString(String.valueOf(id), kept.toString()).apply();
    }

    /** Lets go of a kept alarm: it rang, or was stopped. */
    static void forget(Context context, int id) {
        prefs(context).edit().remove(String.valueOf(id)).apply();
    }

    /**
     * After the phone restarts (or Mise is updated): sets again every kept alarm still to come,
     * and rings straight away one that ended while the phone was off, if it was within the hour.
     */
    static void rearm(Context context) {
        long now = System.currentTimeMillis();
        SharedPreferences kept = prefs(context);
        for (Map.Entry<String, ?> entry : kept.getAll().entrySet()) {
            try {
                int id = Integer.parseInt(entry.getKey());
                JSONObject alarm = new JSONObject(String.valueOf(entry.getValue()));
                long at = alarm.getLong("at");
                String title = alarm.optString("title", "Mise");
                String body = alarm.optString("body", "");
                String recipeId = alarm.optString("recipeId", "");
                String stepId = alarm.optString("stepId", "");
                String stopLabel = alarm.optString("stopLabel", "Stop");
                if (now - at > LATE_LIMIT_MS) forget(context, id);
                else if (at <= now) context.sendBroadcast(ringIntent(context, id, title, body, recipeId, stepId, stopLabel));
                else arm(context, id, at, title, body, recipeId, stepId, stopLabel);
            } catch (NumberFormatException | JSONException e) {
                kept.edit().remove(entry.getKey()).apply();
            }
        }
    }

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static void cancel(Context context, int id) {
        Intent ring = new Intent(context, TimerAlarmReceiver.class).setAction(TimerAlarmReceiver.ACTION_RING);
        PendingIntent operation = PendingIntent.getBroadcast(context, id, ring, PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
        if (operation != null) {
            ((AlarmManager) context.getSystemService(Context.ALARM_SERVICE)).cancel(operation);
            operation.cancel();
        }
        manager(context).cancel(id);
        forget(context, id);
    }

    static NotificationManager manager(Context context) {
        return (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
    }

    /** A high-importance channel that rings on the alarm stream, so it sounds with media muted. */
    static void ensureChannel(Context context, String name, String description) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = manager(context);
        if (nm.getNotificationChannel(OLD_CHANNEL) != null) nm.deleteNotificationChannel(OLD_CHANNEL);
        NotificationChannel channel = nm.getNotificationChannel(CHANNEL);
        if (channel == null) {
            channel = new NotificationChannel(CHANNEL, name, NotificationManager.IMPORTANCE_HIGH);
            Uri sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            if (sound == null) sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            channel.setSound(sound, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            channel.enableVibration(true);
            channel.setVibrationPattern(new long[] { 0, 600, 400, 600 });
            channel.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
        } else {
            channel.setName(name);
        }
        channel.setDescription(description);
        nm.createNotificationChannel(channel);
    }
}
