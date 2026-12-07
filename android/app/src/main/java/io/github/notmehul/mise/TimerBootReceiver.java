package io.github.notmehul.mise;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * A restart of the phone clears every alarm. This sets the kitchen timers
 * again (TimerAlarmPlugin.rearm) without waiting for Mise to be opened, so a
 * timer still rings, or rings at once if it ended while the phone was off.
 */
public class TimerBootReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            TimerAlarmPlugin.rearm(context);
        }
    }
}
