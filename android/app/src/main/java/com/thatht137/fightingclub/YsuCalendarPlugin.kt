package com.thatht137.fightingclub

import android.app.Activity
import android.content.Intent
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.IOException

@CapacitorPlugin(name = "YsuCalendar")
class YsuCalendarPlugin : Plugin() {
    @PluginMethod
    fun save(call: PluginCall) {
        val filename = call.getString("filename") ?: return call.reject("Missing filename")
        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "text/calendar"
            putExtra(Intent.EXTRA_TITLE, filename)
        }
        startActivityForResult(call, intent, "onSave")
    }

    @ActivityCallback
    private fun onSave(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        if (result.resultCode != Activity.RESULT_OK) {
            call.resolve(JSObject().put("saved", false))
            return
        }
        val uri = result.data?.data ?: return call.reject("Missing document URI")
        val content = call.getString("content") ?: return call.reject("Missing calendar")
        Thread {
            try {
                val stream = context.contentResolver.openOutputStream(uri)
                    ?: throw IOException("Unable to open calendar document")
                stream.bufferedWriter(Charsets.UTF_8).use { it.write(content) }
                call.resolve(JSObject().put("saved", true))
            } catch (error: IOException) {
                call.reject("Could not save calendar", error)
            } catch (error: SecurityException) {
                call.reject("Could not save calendar", error)
            }
        }.start()
    }
}
