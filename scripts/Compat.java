package agmod;

import android.app.Activity;
import android.app.ActivityOptions;
import android.app.BroadcastOptions;
import android.app.LocaleManager;
import android.content.AttributionSource;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.ContextWrapper;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.res.Resources;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.LocaleList;
import android.os.Parcelable;
import android.view.WindowMetrics;
import java.io.Serializable;
import java.lang.reflect.Array;
import java.util.List;

public final class Compat {
    private static final ThreadLocal<Long> PENDING_FLAGS = new ThreadLocal<>();

    public static boolean isAtLeast31() {
        return Build.VERSION.SDK_INT >= 31;
    }

    public static boolean isAtLeast33() {
        return Build.VERSION.SDK_INT >= 33;
    }

    public static boolean isAtLeast34() {
        return Build.VERSION.SDK_INT >= 34;
    }

    public static boolean isAtLeast35() {
        return Build.VERSION.SDK_INT >= 35;
    }

    public static Object getSystemService(Context ctx, String name) {
        if ("media_metrics".equals(name) && Build.VERSION.SDK_INT < 31) {
            return null;
        }
        return ctx.getSystemService(name);
    }

    public static Object packageInfoFlagsOf(long flags) {
        if (Build.VERSION.SDK_INT >= 33) {
            return Api33.packageInfoFlagsOf(flags);
        }
        PENDING_FLAGS.set(flags);
        return null;
    }

    public static PackageInfo getPackageInfo(PackageManager pm, String pkg, Object flagsObj)
            throws PackageManager.NameNotFoundException {
        if (Build.VERSION.SDK_INT >= 33) {
            return Api33.getPackageInfo(pm, pkg, flagsObj);
        }
        Long f = PENDING_FLAGS.get();
        PENDING_FLAGS.remove();
        int intFlags = f != null ? f.intValue() : 0;
        return pm.getPackageInfo(pkg, intFlags);
    }

    public static Object resolveInfoFlagsOf(long flags) {
        if (Build.VERSION.SDK_INT >= 33) {
            return Api33.resolveInfoFlagsOf(flags);
        }
        PENDING_FLAGS.set(flags);
        return null;
    }

    @SuppressWarnings("deprecation")
    public static List<ResolveInfo> queryIntentActivities(PackageManager pm, Intent intent, Object flagsObj) {
        if (Build.VERSION.SDK_INT >= 33) {
            return Api33.queryIntentActivities(pm, intent, flagsObj);
        }
        Long f = PENDING_FLAGS.get();
        PENDING_FLAGS.remove();
        int intFlags = f != null ? f.intValue() : 0;
        return pm.queryIntentActivities(intent, intFlags);
    }

    @SuppressWarnings("unchecked")
    public static <T extends android.os.Parcelable> java.util.ArrayList<T> getParcelableArrayList(
            Bundle bundle, String key, Class<T> clazz) {
        if (bundle == null) return null;
        if (Build.VERSION.SDK_INT >= 33) {
            return Api33.getParcelableArrayList(bundle, key, clazz);
        }
        java.util.ArrayList<T> result = new java.util.ArrayList<>();
        java.util.ArrayList<?> raw = bundle.getParcelableArrayList(key);
        if (raw != null) {
            for (Object o : raw) {
                if (clazz.isInstance(o)) {
                    result.add((T) o);
                }
            }
        }
        return result;
    }

    @SuppressWarnings({"deprecation", "unchecked"})
    public static <T> T getParcelable(Bundle bundle, String key, Class<T> clazz) {
        if (bundle == null) return null;
        if (Build.VERSION.SDK_INT >= 33) {
            return Api33.getParcelable(bundle, key, clazz);
        }
        Parcelable p = bundle.getParcelable(key);
        return clazz.isInstance(p) ? (T) p : null;
    }

    @SuppressWarnings({"deprecation", "unchecked"})
    public static <T> T[] getParcelableArray(Bundle bundle, String key, Class<T> clazz) {
        if (bundle == null) return null;
        if (Build.VERSION.SDK_INT >= 33) {
            return Api33.getParcelableArray(bundle, key, clazz);
        }
        Parcelable[] arr = bundle.getParcelableArray(key);
        if (arr == null) return null;
        T[] out = (T[]) Array.newInstance(clazz, arr.length);
        for (int i = 0; i < arr.length; i++) {
            out[i] = clazz.isInstance(arr[i]) ? (T) arr[i] : null;
        }
        return out;
    }

    @SuppressWarnings({"deprecation", "unchecked"})
    public static <T extends Serializable> T getSerializable(Bundle bundle, String key, Class<T> clazz) {
        if (bundle == null) return null;
        if (Build.VERSION.SDK_INT >= 33) {
            return Api33.getSerializable(bundle, key, clazz);
        }
        Serializable s = bundle.getSerializable(key);
        return clazz.isInstance(s) ? (T) s : null;
    }

    @SuppressWarnings({"deprecation", "unchecked"})
    public static <T extends Serializable> T getSerializableExtra(Intent intent, String key, Class<T> clazz) {
        if (intent == null) return null;
        if (Build.VERSION.SDK_INT >= 33) {
            return Api33.getSerializableExtra(intent, key, clazz);
        }
        Serializable s = intent.getSerializableExtra(key);
        return clazz.isInstance(s) ? (T) s : null;
    }

    @SuppressWarnings({"deprecation", "unchecked"})
    public static <T> T getParcelableExtra(Intent intent, String key, Class<T> clazz) {
        if (intent == null) return null;
        if (Build.VERSION.SDK_INT >= 33) {
            return Api33.getParcelableExtra(intent, key, clazz);
        }
        Parcelable p = intent.getParcelableExtra(key);
        return clazz.isInstance(p) ? (T) p : null;
    }

    public static ActivityOptions setSplashScreenStyle(ActivityOptions opts, int style) {
        if (Build.VERSION.SDK_INT >= 33 && opts != null) {
            return Api33.setSplashScreenStyle(opts, style);
        }
        return opts;
    }

    public static ActivityOptions setPendingIntentBackgroundActivityStartMode(ActivityOptions opts, int mode) {
        if (Build.VERSION.SDK_INT >= 34 && opts != null) {
            return Api34.setPendingIntentBackgroundActivityStartMode(opts, mode);
        }
        return opts;
    }

    public static ActivityOptions setShareIdentityEnabled(ActivityOptions opts, boolean enabled) {
        if (Build.VERSION.SDK_INT >= 34 && opts != null) {
            return Api34.setShareIdentityEnabled(opts, enabled);
        }
        return opts;
    }

    public static Object broadcastOptionsMakeBasic() {
        if (Build.VERSION.SDK_INT >= 34) {
            return Api34.broadcastOptionsMakeBasic();
        }
        return null;
    }

    public static Object broadcastOptionsSetShareIdentityEnabled(Object opts, boolean enabled) {
        if (Build.VERSION.SDK_INT >= 34 && opts != null) {
            return Api34.broadcastOptionsSetShareIdentityEnabled(opts, enabled);
        }
        return opts;
    }

    public static Bundle broadcastOptionsToBundle(Object opts) {
        if (Build.VERSION.SDK_INT >= 34 && opts != null) {
            return Api34.broadcastOptionsToBundle(opts);
        }
        return null;
    }

    public static void sendBroadcastWithOptions(Context ctx, Intent intent, String receiverPermission, Bundle options) {
        if (Build.VERSION.SDK_INT >= 34 && options != null) {
            Api34.sendBroadcast(ctx, intent, receiverPermission, options);
        } else {
            ctx.sendBroadcast(intent, receiverPermission);
        }
    }

    public static Intent registerReceiver(Context ctx, BroadcastReceiver rec, IntentFilter filter, int flags) {
        if (Build.VERSION.SDK_INT < 33) {
            return ctx.registerReceiver(rec, filter, flags & ~6);
        }
        return ctx.registerReceiver(rec, filter, flags);
    }

    public static Intent registerReceiver(
            Context ctx, BroadcastReceiver rec, IntentFilter filter, String perm, Handler h, int flags) {
        if (Build.VERSION.SDK_INT < 33) {
            return ctx.registerReceiver(rec, filter, perm, h, flags & ~6);
        }
        return ctx.registerReceiver(rec, filter, perm, h, flags);
    }

    public static boolean isUiContext(Context ctx) {
        if (ctx == null) return false;
        if (Build.VERSION.SDK_INT >= 31) {
            return Api31.isUiContext(ctx);
        }
        Context cur = ctx;
        while (cur instanceof ContextWrapper) {
            if (cur instanceof Activity) return true;
            cur = ((ContextWrapper) cur).getBaseContext();
        }
        return cur instanceof Activity;
    }

    public static float getWindowMetricsDensity(WindowMetrics wm) {
        if (Build.VERSION.SDK_INT >= 34 && wm != null) {
            return Api34.getWindowMetricsDensity(wm);
        }
        return Resources.getSystem().getDisplayMetrics().density;
    }

    public static String getAttributionTagFromSource(Object attrSrc) {
        if (Build.VERSION.SDK_INT >= 31 && attrSrc != null) {
            return Api31.getAttributionTag(attrSrc);
        }
        return null;
    }

    public static LocaleList getApplicationLocales(Object mgr) {
        if (Build.VERSION.SDK_INT >= 33 && mgr != null) {
            return Api33.getApplicationLocales(mgr);
        }
        return LocaleList.getEmptyLocaleList();
    }

    public static void setApplicationLocales(Object mgr, LocaleList locales) {
        if (Build.VERSION.SDK_INT >= 33 && mgr != null) {
            Api33.setApplicationLocales(mgr, locales);
        }
    }

    private static final class Api31 {
        static boolean isUiContext(Context ctx) {
            return ctx.isUiContext();
        }

        static String getAttributionTag(Object src) {
            return ((AttributionSource) src).getAttributionTag();
        }
    }

    private static final class Api33 {
        static Object packageInfoFlagsOf(long flags) {
            return PackageManager.PackageInfoFlags.of(flags);
        }

        static PackageInfo getPackageInfo(PackageManager pm, String pkg, Object flagsObj)
                throws PackageManager.NameNotFoundException {
            return pm.getPackageInfo(pkg, (PackageManager.PackageInfoFlags) flagsObj);
        }

        static Object resolveInfoFlagsOf(long flags) {
            return PackageManager.ResolveInfoFlags.of(flags);
        }

        static List<ResolveInfo> queryIntentActivities(PackageManager pm, Intent intent, Object flagsObj) {
            return pm.queryIntentActivities(intent, (PackageManager.ResolveInfoFlags) flagsObj);
        }

        static <T> T getParcelable(Bundle b, String k, Class<T> c) {
            return b.getParcelable(k, c);
        }

        static <T extends android.os.Parcelable> java.util.ArrayList<T> getParcelableArrayList(
                Bundle b, String k, Class<T> c) {
            return b.getParcelableArrayList(k, c);
        }

        static <T> T[] getParcelableArray(Bundle b, String k, Class<T> c) {
            return b.getParcelableArray(k, c);
        }

        static <T extends Serializable> T getSerializable(Bundle b, String k, Class<T> c) {
            return b.getSerializable(k, c);
        }

        static <T extends Serializable> T getSerializableExtra(Intent i, String k, Class<T> c) {
            return i.getSerializableExtra(k, c);
        }

        static <T> T getParcelableExtra(Intent i, String k, Class<T> c) {
            return i.getParcelableExtra(k, c);
        }

        static ActivityOptions setSplashScreenStyle(ActivityOptions opts, int style) {
            return opts.setSplashScreenStyle(style);
        }

        static LocaleList getApplicationLocales(Object mgr) {
            return ((LocaleManager) mgr).getApplicationLocales();
        }

        static void setApplicationLocales(Object mgr, LocaleList locales) {
            ((LocaleManager) mgr).setApplicationLocales(locales);
        }
    }

    private static final class Api34 {
        static ActivityOptions setPendingIntentBackgroundActivityStartMode(ActivityOptions opts, int mode) {
            return opts.setPendingIntentBackgroundActivityStartMode(mode);
        }

        static ActivityOptions setShareIdentityEnabled(ActivityOptions opts, boolean enabled) {
            return opts.setShareIdentityEnabled(enabled);
        }

        static Object broadcastOptionsMakeBasic() {
            return BroadcastOptions.makeBasic();
        }

        static Object broadcastOptionsSetShareIdentityEnabled(Object opts, boolean enabled) {
            return ((BroadcastOptions) opts).setShareIdentityEnabled(enabled);
        }

        static Bundle broadcastOptionsToBundle(Object opts) {
            return ((BroadcastOptions) opts).toBundle();
        }

        static void sendBroadcast(Context ctx, Intent intent, String perm, Bundle options) {
            ctx.sendBroadcast(intent, perm, options);
        }

        static float getWindowMetricsDensity(WindowMetrics wm) {
            return wm.getDensity();
        }
    }
}
