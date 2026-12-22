package com.yakovabrams.kosherlens;

import android.app.Activity;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.view.*;
import android.webkit.*;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import androidx.webkit.WebViewFeature;
import androidx.webkit.WebViewCompat;
import java.io.*;
import java.util.*;

public final class MainActivity extends Activity {
    static final String HOME="https://appassets.androidplatform.net";
    WebView web;
    Store store;
    PermissionRequest pending;
    ValueCallback<Uri[]> files;
    Uri output;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        web=new WebView(this);
        setContentView(web);
        web.setOnApplyWindowInsetsListener((v,w)->{
            if(android.os.Build.VERSION.SDK_INT>=30){
                android.graphics.Insets i=w.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
                v.setPadding(i.left,i.top,i.right,i.bottom);
            }
            return w;
        });
        WebSettings settings=web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        if(!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)){
            Toast.makeText(this,"Update Android System WebView to use KosherLens",Toast.LENGTH_LONG).show();
            finish();return;
        }
        store=new Store(this);
        WebViewCompat.addWebMessageListener(web,"KLPlay",Collections.singleton(HOME),(view,msg,origin,main,reply)->{
            if(main && msg.getData()!=null)store.message(msg.getData(),reply);
        });
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                Uri u=r.getUrl();
                if(!HOME.substring(8).equals(u.getHost()))return null;
                String path=u.getPath().substring(1);
                if(path.isEmpty())path="index.html";
                String mime=switch(path.substring(path.lastIndexOf('.')+1)){
                    case "html" -> "text/html"; case "js","mjs" -> "text/javascript";
                    case "css" -> "text/css"; case "json" -> "application/json";
                    case "svg" -> "image/svg+xml"; case "woff2" -> "font/woff2";
                    case "wasm" -> "application/wasm"; default -> "application/octet-stream";
                };
                try{
                    if(path.contains(".."))throw new IOException();
                    return new WebResourceResponse(mime,null,getAssets().open(path));
                }catch(IOException missing){return new WebResourceResponse("text/plain","UTF-8",404,"Missing",null,null);}
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
                Uri u=r.getUrl();
                if(u.toString().equals(HOME+"/index.html"))return false;
                if(r.isForMainFrame() && "https".equals(u.getScheme()) && r.hasGesture())
                    try{startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(ActivityNotFoundException ignored){}
                return true;
            }
            @Override public void onPageFinished(WebView v,String url){
                if(url.equals(HOME+"/index.html"))v.evaluateJavascript("globalThis.scanLog?.configure('https://kosher-lens-production.up.railway.app/')",null);
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public void onPermissionRequest(PermissionRequest r){
                if(!r.getOrigin().toString().equals(HOME+"/")&&!r.getOrigin().toString().equals(HOME)
                   ||pending!=null||!Arrays.asList(r.getResources()).contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)){r.deny();return;}
                pending=r;
                if(camera())grant();else ask();
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest r){if(pending==r)pending=null;}
            @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams params){
                if(files!=null)files.onReceiveValue(null);
                files=cb;output=null;
                if(params.isCaptureEnabled()&&!camera())ask();else choose(params.isCaptureEnabled());
                return true;
            }
        });
        web.loadUrl(HOME+"/index.html");
    }
    boolean camera(){return checkSelfPermission(android.Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED;}
    void ask(){requestPermissions(new String[]{android.Manifest.permission.CAMERA},7);}
    void grant(){
        if(camera())pending.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});else pending.deny();
        pending=null;
    }
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] results){
        super.onRequestPermissionsResult(code,permissions,results);
        if(code==7){if(pending!=null)grant();else if(files!=null)choose(camera());}
    }
    void choose(boolean capture){
        try{
            Intent intent=new Intent(Intent.ACTION_GET_CONTENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE);
            if(capture){
                File dir=new File(getCacheDir(),"photos");dir.mkdirs();
                output=FileProvider.getUriForFile(this,getPackageName()+".photos",new File(dir,"capture.jpg"));
                intent=new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT,output)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            }
            startActivityForResult(intent,8);
        }catch(Exception error){files.onReceiveValue(null);files=null;}
    }
    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        if(code==8&&files!=null){
            Uri image=output!=null?output:data==null?null:data.getData();
            files.onReceiveValue(result==RESULT_OK&&image!=null&&"content".equals(image.getScheme())?new Uri[]{image}:null);
            files=null;output=null;
        }
    }
    @Override protected void onResume(){super.onResume();if(web!=null){web.onResume();web.evaluateJavascript("globalThis.plans?.refresh()",null);}}
    @Override protected void onPause(){web.onPause();super.onPause();}
    @Override protected void onDestroy(){
        if(store!=null)store.close();
        web.destroy();new File(getCacheDir(),"photos/capture.jpg").delete();super.onDestroy();
    }
}
