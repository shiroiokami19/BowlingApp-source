package com.bowling.analytics;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Rect;
import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

// Lecture OCR locale (ML Kit), sans Firebase ni google-services.json.
@CapacitorPlugin(name = "SheetOcr")
public class SheetOcrPlugin extends Plugin {

    private JSArray point(double x, double y) {
        JSArray a = new JSArray();
        try {
            a.put(x);
            a.put(y);
        } catch (org.json.JSONException ignored) {
            // coordonnée non finie : ignorée
        }
        return a;
    }

    @PluginMethod
    public void detectText(PluginCall call) {
        String base64 = call.getString("base64");
        if (base64 == null || base64.isEmpty()) {
            call.reject("NO_IMAGE");
            return;
        }

        try {
            int comma = base64.indexOf(',');
            if (comma >= 0) base64 = base64.substring(comma + 1);
            byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
            Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
            if (bitmap == null) {
                call.reject("INVALID_IMAGE");
                return;
            }

            final int width = bitmap.getWidth();
            final int height = bitmap.getHeight();
            final TextRecognizer recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
            InputImage image = InputImage.fromBitmap(bitmap, 0);

            recognizer.process(image)
                .addOnSuccessListener(visionText -> {
                    JSArray detections = new JSArray();
                    for (Text.TextBlock block : visionText.getTextBlocks()) {
                        for (Text.Line line : block.getLines()) {
                            JSObject detection = new JSObject();
                            detection.put("text", line.getText());
                            Rect box = line.getBoundingBox();
                            if (box != null && width > 0 && height > 0) {
                                double left = box.left / (double) width;
                                double right = box.right / (double) width;
                                // Repère inversé (y vers le haut), comme le plugin d'origine :
                                // les lignes du haut ont un y plus grand.
                                double top = (height - box.top) / (double) height;
                                double bottom = (height - box.bottom) / (double) height;
                                detection.put("topLeft", point(left, top));
                                detection.put("topRight", point(right, top));
                                detection.put("bottomRight", point(right, bottom));
                                detection.put("bottomLeft", point(left, bottom));
                            }
                            detections.put(detection);
                        }
                    }
                    JSObject result = new JSObject();
                    result.put("textDetections", detections);
                    call.resolve(result);
                    recognizer.close();
                })
                .addOnFailureListener(e -> {
                    call.reject("OCR_FAILED", e);
                    recognizer.close();
                });
        } catch (Exception e) {
            call.reject("OCR_ERROR", e);
        }
    }
}
