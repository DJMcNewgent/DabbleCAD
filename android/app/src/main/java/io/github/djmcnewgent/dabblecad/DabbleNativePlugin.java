package io.github.djmcnewgent.dabblecad;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.webkit.MimeTypeMap;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import org.json.JSONObject;

/**
 * The native side of src/renderer/platform.js on Android: designs are kept as files in the
 * app's private storage, and exports are written through the system "save as" screen.
 */
@CapacitorPlugin(name = "DabbleNative")
public class DabbleNativePlugin extends Plugin {

    /**
     * The export that is waiting for the user to choose where to save it. It is kept in a file,
     * never in a plugin call: Capacitor stores the options of the call that opened another screen
     * in the activity's saved state, and Android stops an app whose saved state is over about 1 MB.
     */
    private File stagedFile() {
        return new File(getContext().getCacheDir(), "export.tmp");
    }

    @Override
    public void load() {
        // Back closes the open dialog or menu in the page; the page asks to leave when nothing is open.
        getActivity()
            .getOnBackPressedDispatcher()
            .addCallback(
                getActivity(),
                new OnBackPressedCallback(true) {
                    @Override
                    public void handleOnBackPressed() {
                        bridge.triggerWindowJSEvent("dabbleBack");
                    }
                }
            );
    }

    /** Resolve a relative path inside the app's storage, refusing anything that would leave it. */
    private File resolve(String path) throws IOException {
        if (path == null || path.isEmpty()) throw new IOException("No path given");
        File base = new File(getContext().getFilesDir(), "dabblecad").getCanonicalFile();
        File file = new File(base, path).getCanonicalFile();
        if (!file.getPath().startsWith(base.getPath() + File.separator)) throw new IOException("Path is outside the app's storage");
        return file;
    }

    @PluginMethod
    public void readText(PluginCall call) {
        try {
            File file = resolve(call.getString("path"));
            JSObject ret = new JSObject();
            if (!file.isFile()) {
                ret.put("text", JSONObject.NULL);
            } else {
                try (InputStream in = new FileInputStream(file)) {
                    ret.put("text", new String(readAll(in), StandardCharsets.UTF_8));
                }
            }
            call.resolve(ret);
        } catch (IOException e) {
            call.reject(e.getMessage(), e);
        }
    }

    @PluginMethod
    public void writeText(PluginCall call) {
        String text = call.getString("text");
        if (text == null) {
            call.reject("No text given");
            return;
        }
        try {
            File file = resolve(call.getString("path"));
            File dir = file.getParentFile();
            if (dir != null && !dir.isDirectory() && !dir.mkdirs()) throw new IOException("Could not create the folder");
            // write beside the file and swap it in, so a crash never leaves half a design behind
            File tmp = new File(dir, file.getName() + ".tmp");
            try (FileOutputStream out = new FileOutputStream(tmp)) {
                out.write(text.getBytes(StandardCharsets.UTF_8));
                out.getFD().sync();
            }
            if (!tmp.renameTo(file)) {
                tmp.delete();
                throw new IOException("Could not save the file");
            }
            call.resolve();
        } catch (IOException e) {
            call.reject(e.getMessage(), e);
        }
    }

    @PluginMethod
    public void remove(PluginCall call) {
        try {
            File file = resolve(call.getString("path"));
            if (file.isFile() && !file.delete()) throw new IOException("Could not delete the file");
            call.resolve();
        } catch (IOException e) {
            call.reject(e.getMessage(), e);
        }
    }

    /** Add a piece ({ data: base64, first }) to the file that saveFile will save; "first" starts it afresh. */
    @PluginMethod
    public void stageFile(PluginCall call) {
        String data = call.getString("data");
        if (data == null) {
            call.reject("No data given");
            return;
        }
        boolean first = Boolean.TRUE.equals(call.getBoolean("first", false));
        try (FileOutputStream out = new FileOutputStream(stagedFile(), !first)) {
            out.write(Base64.decode(data, Base64.DEFAULT));
            call.resolve();
        } catch (IllegalArgumentException e) {
            call.reject("The file data is not valid", e);
        } catch (IOException e) {
            call.reject("Could not prepare the file: " + e.getMessage(), e);
        }
    }

    /** Ask where to save the staged file ({ name }); resolves to { name }, or {} when dismissed. */
    @PluginMethod
    public void saveFile(PluginCall call) {
        String name = call.getString("name", "design");
        if (!stagedFile().isFile()) {
            call.reject("There is nothing to save");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mimeType(name));
        intent.putExtra(Intent.EXTRA_TITLE, name);
        startActivityForResult(call, intent, "saveFileResult");
    }

    @ActivityCallback
    private void saveFileResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        final File staged = stagedFile();
        Intent intent = result.getData();
        final Uri uri = intent == null ? null : intent.getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            staged.delete();
            call.resolve(new JSObject());
            return;
        }
        bridge.execute(() -> {
            try (InputStream in = new FileInputStream(staged); OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt")) {
                if (out == null) throw new IOException("Could not open the chosen file");
                byte[] buf = new byte[65536];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                JSObject ret = new JSObject();
                ret.put("name", displayName(uri));
                call.resolve(ret);
            } catch (IOException | SecurityException e) {
                call.reject("Could not save the file: " + e.getMessage(), e);
            } finally {
                staged.delete();
            }
        });
    }

    @PluginMethod
    public void openUrl(PluginCall call) {
        String url = call.getString("url", "");
        Uri uri = Uri.parse(url);
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.US);
        if (!scheme.equals("https") && !scheme.equals("http") && !scheme.equals("mailto")) {
            call.reject("Only web and mail links can be opened");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (RuntimeException e) {
            call.reject("No app can open this link", e);
        }
    }

    /** Leave the app without closing it, as Back does on the home screen of any app. */
    @PluginMethod
    public void minimize(PluginCall call) {
        getActivity().moveTaskToBack(true);
        call.resolve();
    }

    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[65536];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        return out.toByteArray();
    }

    /** Formats Android does not know (.stl, .dabble, .gcode ...) are saved as plain bytes so the name is kept. */
    private static String mimeType(String name) {
        int dot = name.lastIndexOf('.');
        String ext = dot < 0 ? "" : name.substring(dot + 1).toLowerCase(Locale.US);
        String type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
        return type == null ? "application/octet-stream" : type;
    }

    private String displayName(Uri uri) {
        try (Cursor c = getContext().getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst() && !c.isNull(0)) return c.getString(0);
        } catch (RuntimeException e) {
            // some providers do not answer queries; fall back to the address
        }
        String last = uri.getLastPathSegment();
        return last == null ? "file" : last;
    }
}
