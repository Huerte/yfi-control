package com.yficontrol.hgu;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.RouteInfo;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Plain HTTP to the router, always over WiFi (Android may otherwise pick mobile data). */
@CapacitorPlugin(name = "RouterNet")
public class RouterNetPlugin extends Plugin {
    private final ExecutorService pool = Executors.newCachedThreadPool();

    private ConnectivityManager cm() {
        return (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
    }

    @SuppressWarnings("deprecation")
    private Network wifi() {
        for (Network n : cm().getAllNetworks()) {
            NetworkCapabilities c = cm().getNetworkCapabilities(n);
            if (c != null && c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                    && !c.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) return n;
        }
        return null;
    }

    @PluginMethod
    public void info(PluginCall call) {
        JSObject out = new JSObject();
        JSArray ips = new JSArray();
        Network n = wifi();
        LinkProperties lp = n == null ? null : cm().getLinkProperties(n);
        if (lp != null) {
            for (LinkAddress a : lp.getLinkAddresses()) {
                if (a.getAddress() instanceof Inet4Address) ips.put(a.getAddress().getHostAddress());
            }
            for (RouteInfo r : lp.getRoutes()) {
                if (r.isDefaultRoute() && r.getGateway() instanceof Inet4Address) out.put("gateway", r.getGateway().getHostAddress());
            }
        }
        out.put("ips", ips);
        call.resolve(out);
    }

    @PluginMethod
    public void request(PluginCall call) {
        pool.execute(() -> {
            HttpURLConnection con = null;
            try {
                URL url = new URL(call.getString("url"));
                // The router password travels over this: home-network addresses only.
                if (!url.getProtocol().equals("http") || !url.getHost().matches(
                        "(10\\.\\d+|192\\.168|172\\.(1[6-9]|2\\d|3[01]))\\.\\d+\\.\\d+")) {
                    call.reject("Not a home-network address: " + url.getHost());
                    return;
                }
                Network n = wifi();
                if (n == null) { call.reject("This phone is not connected to WiFi"); return; }
                con = (HttpURLConnection) n.openConnection(url);
                int timeout = call.getInt("timeout", 15000);
                con.setConnectTimeout(timeout);
                con.setReadTimeout(timeout);
                con.setInstanceFollowRedirects(false);
                con.setUseCaches(false);
                con.setRequestProperty("Connection", "close");
                con.setRequestMethod(call.getString("method", "GET"));
                JSObject headers = call.getObject("headers", new JSObject());
                for (Iterator<String> it = headers.keys(); it.hasNext();) {
                    String k = it.next();
                    con.setRequestProperty(k, headers.getString(k));
                }
                String body = call.getString("body");
                if (body != null) {
                    byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                    con.setDoOutput(true);
                    con.setFixedLengthStreamingMode(bytes.length); // also stops silent re-sending of a POST
                    try (OutputStream os = con.getOutputStream()) { os.write(bytes); }
                }
                int status = con.getResponseCode();
                ByteArrayOutputStream buf = new ByteArrayOutputStream();
                InputStream in = status >= 400 ? con.getErrorStream() : con.getInputStream();
                if (in != null) {
                    try (InputStream s = in) {
                        byte[] chunk = new byte[8192];
                        for (int r; (r = s.read(chunk)) != -1;) buf.write(chunk, 0, r);
                    }
                }
                JSObject out = new JSObject();
                out.put("status", status);
                String location = con.getHeaderField("Location");
                out.put("location", location == null ? "" : location);
                out.put("data", Base64.encodeToString(buf.toByteArray(), Base64.NO_WRAP));
                call.resolve(out);
            } catch (SocketTimeoutException e) {
                call.reject("The router did not answer in time", "TIMEOUT");
            } catch (Exception e) {
                call.reject(e.toString());
            } finally {
                if (con != null) con.disconnect();
            }
        });
    }

    @PluginMethod
    public void saveFile(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("application/json");
        i.putExtra(Intent.EXTRA_TITLE, call.getString("name", "backup.json"));
        startActivityForResult(call, i, "onSaveTarget");
    }

    @ActivityCallback
    private void onSaveTarget(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject out = new JSObject();
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            out.put("saved", false);
            call.resolve(out);
            return;
        }
        try (OutputStream os = getContext().getContentResolver().openOutputStream(result.getData().getData(), "wt")) {
            os.write(call.getString("text", "").getBytes(StandardCharsets.UTF_8));
            out.put("saved", true);
            call.resolve(out);
        } catch (Exception e) {
            call.reject(e.toString());
        }
    }
}

