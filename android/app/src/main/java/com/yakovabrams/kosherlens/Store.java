package com.yakovabrams.kosherlens;

import android.content.Intent;
import android.net.Uri;
import androidx.webkit.JavaScriptReplyProxy;
import com.android.billingclient.api.*;
import org.json.JSONObject;
import java.util.*;
import java.util.concurrent.*;
import java.net.*;
import java.io.*;
import static com.android.billingclient.api.BillingClient.ProductType.*;

final class Store {
    final MainActivity app;
    final BillingClient client;
    final ExecutorService worker=Executors.newSingleThreadExecutor();
    final Map<String,BillingFlowParams.ProductDetailsParams> offers=new HashMap<>();
    final List<Runnable> waiting=new ArrayList<>();
    boolean connecting;
    Reply checkout;
    static final String API="https://kosher-lens-production.up.railway.app/api/play";
    Store(MainActivity app){
        this.app=app;
        client=BillingClient.newBuilder(app).enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .setListener((r,items)->{
                Reply target=checkout;checkout=null;
                if(target==null){app.web.evaluateJavascript("globalThis.plans?.refresh()",null);return;}
                if(!ok(r)){target.notice(r.getResponseCode()==1?"Purchase cancelled.":"Check purchases using Restore.");return;}
                refresh(target,false);
            }).build();
    }
    static boolean ok(BillingResult r){return r.getResponseCode()==BillingClient.BillingResponseCode.OK;}
    final class Reply {
        final int id;
        final JavaScriptReplyProxy proxy;
        Reply(int id,JavaScriptReplyProxy proxy){this.id=id;this.proxy=proxy;}
        void send(JSONObject data){
            app.runOnUiThread(()->{if(!app.isDestroyed())try{proxy.postMessage(data.put("id",id).toString());}catch(Exception ignored){}});
        }
        void notice(String value){send(new JSONObject(Collections.singletonMap("notice",value)));}
    }
    void message(String raw,JavaScriptReplyProxy reply){
        try{
            JSONObject data=new JSONObject(raw);
            String action=data.getString("action");
            Reply out=new Reply(data.getInt("id"),reply);
            if(action.equals("manage")){
                app.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://play.google.com/store/account/subscriptions")));
                out.notice("Manage your plan in Google Play.");return;
            }
            if(!action.equals("status")&&!action.equals("offers")&&!action.equals("restore")&&!offers.containsKey(action)){
                out.notice("Reopen plans for current offers.");return;
            }
            Runnable task=()->{
                if(!client.isReady()){unavailable(out);return;}
                if(action.equals("status")||action.equals("restore")||action.equals("offers")){
                    refresh(out,action.equals("offers"));return;
                }
                if(checkout!=null||!offers.containsKey(action)){out.notice("Reopen plans to refresh store prices.");return;}
                checkout=out;
                BillingFlowParams.ProductDetailsParams selected=offers.get(action);
                offers.clear();
                BillingFlowParams params=BillingFlowParams.newBuilder().setProductDetailsParamsList(Collections.singletonList(selected)).build();
                if(!ok(client.launchBillingFlow(app,params))){checkout=null;out.notice("Checkout unavailable.");}
            };
            if(client.isReady()){task.run();return;}
            waiting.add(task);
            if(connecting)return;
            connecting=true;
            client.startConnection(new BillingClientStateListener(){
                public void onBillingSetupFinished(BillingResult r){
                    connecting=false;
                    List<Runnable> tasks=new ArrayList<>(waiting);waiting.clear();
                    for(Runnable work:tasks)work.run();
                }
                public void onBillingServiceDisconnected(){connecting=false;}
            });
        }catch(Exception ignored){}
    }
    JSONObject verify(Purchase p) throws Exception {
        HttpURLConnection c=(HttpURLConnection)new URL(API).openConnection();
        c.setConnectTimeout(6000);c.setReadTimeout(10000);c.setInstanceFollowRedirects(false);
        try{
            if(p!=null){
                c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");
                try(OutputStream out=c.getOutputStream()){
                    out.write(new JSONObject().put("product",p.getProducts().get(0)).put("token",p.getPurchaseToken()).toString().getBytes("UTF-8"));
                }
            }
            try(Scanner in=new Scanner(c.getInputStream(),"UTF-8")){return new JSONObject(in.useDelimiter("\\A").next());}
        }finally{c.disconnect();}
    }
    // Limit offline access to the earlier of store expiry and 24 hours after verification.
    void unavailable(Reply out){
        try{
            JSONObject saved=new JSONObject(app.getSharedPreferences("billing",0).getString("verified","{}"));
            long now=System.currentTimeMillis();
            long deadline=Math.min(saved.optLong("until"),saved.optLong("verifiedAt")+86400000L);
            if(now>=saved.optLong("verifiedAt")&&now<deadline){
                out.send(saved.put("until",deadline).put("notice","Offline access. Reconnect to refresh your plan."));return;
            }
        }catch(Exception ignored){}
        out.send(new JSONObject(Collections.singletonMap("notice","Connect to verify purchases, then try Restore.")));
    }
    void refresh(Reply out,boolean show){
        client.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(SUBS).build(),(r,subs)->{
            if(!ok(r)){unavailable(out);return;}
            client.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(INAPP).build(),(s,items)->{
                if(!ok(s)){unavailable(out);return;}
                worker.execute(()->{
                    try{
                        JSONObject state=new JSONObject().put("tier","free");
                        List<Purchase> purchases=new ArrayList<>(subs);purchases.addAll(items);
                        boolean pending=false;
                        for(Purchase p:purchases){
                            if(p.getPurchaseState()!=Purchase.PurchaseState.PURCHASED){pending=true;continue;}
                            JSONObject result=verify(p);
                            if("pro".equals(result.optString("tier"))||"free".equals(state.optString("tier")))state=result;
                        }
                        app.getSharedPreferences("billing",0).edit().putString("verified",
                            state.put("verifiedAt",System.currentTimeMillis()).toString()).apply();
                        if(pending)state.put("notice","Pending payment. Access starts after confirmation.");
                        if(show&&!pending&&"free".equals(state.getString("tier"))&&verify(null).optBoolean("ready")){
                            app.runOnUiThread(()->prices(out,INAPP,new JSONObject()));
                        }else out.send(state);
                    }catch(Exception failed){unavailable(out);}
                });
            });
        });
    }
    void prices(Reply out,String type,JSONObject prices){
        if(INAPP.equals(type))offers.clear();
        String product=INAPP.equals(type)?"kl_travel14":"kl_pro";
        QueryProductDetailsParams.Product item=QueryProductDetailsParams.Product.newBuilder().setProductId(product).setProductType(type).build();
        client.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(Collections.singletonList(item)).build(),(r,data)->{
            if(ok(r))for(ProductDetails p:data.getProductDetailsList()){
                if(INAPP.equals(type)){
                    ProductDetails.OneTimePurchaseOfferDetails d=p.getOneTimePurchaseOfferDetails();
                    if(d!=null)add(prices,"travel",p,d.getOfferToken(),d.getFormattedPrice());
                }else if(p.getSubscriptionOfferDetails()!=null)for(ProductDetails.SubscriptionOfferDetails o:p.getSubscriptionOfferDetails()){
                    if(o.getOfferId()!=null)continue;
                    String id=o.getBasePlanId();
                    List<ProductDetails.PricingPhase> phases=o.getPricingPhases().getPricingPhaseList();
                    if(phases.size()!=1)continue;
                    ProductDetails.PricingPhase phase=phases.get(0);
                    if("monthly".equals(id)&&"P1M".equals(phase.getBillingPeriod())||"annual".equals(id)&&"P1Y".equals(phase.getBillingPeriod()))
                        add(prices,id,p,o.getOfferToken(),phase.getFormattedPrice());
                }
            }
            if(INAPP.equals(type))prices(out,SUBS,prices);
            else out.send(new JSONObject(Collections.singletonMap("prices",prices)));
        });
    }
    void add(JSONObject prices,String key,ProductDetails p,String token,String price){
        BillingFlowParams.ProductDetailsParams.Builder b=BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(p);
        if(token!=null&&!token.isEmpty())b.setOfferToken(token);
        offers.put(key,b.build());
        try{prices.put(key,price);}catch(Exception ignored){}
    }
    void close(){client.endConnection();worker.shutdown();}
}
