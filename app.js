var STORE={history:"smartride.history.v1",geo:"smartride.geocode.v1",observations:"smartride.fare-observations.v1",communityClient:"smartride.community-client.v1"};
var COMMUNITY_API_URL=""; // Set this to the deployed Google Apps Script web-app URL to enable cross-user confirmations.
var currentRoute=null,lastGeoRequest=0;
function $(s,r){return (r||document).querySelector(s)}
function $$(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
function notify(m){var e=$("#toast");e.textContent=m;e.classList.add("show");clearTimeout(notify.t);notify.t=setTimeout(function(){e.classList.remove("show")},3800)}
function esc(v){return String(v==null?"":v).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function getHistory(){try{var x=JSON.parse(localStorage.getItem(STORE.history)||"[]");return Array.isArray(x)?x:[]}catch(e){return []}}
function getObservations(){try{var x=JSON.parse(localStorage.getItem(STORE.observations)||"[]");return Array.isArray(x)?x:[]}catch(e){return []}}
function renderHistory(){var h=getHistory();$("#history-panel").classList.toggle("hidden",!h.length);$("#history-list").innerHTML=h.map(function(x){return '<span class="history-item">'+esc(x.from)+' → '+esc(x.to)+' · '+esc(x.provider)+' · ₹'+esc(x.fare)+'</span>'}).join("")}
function wait(ms){return new Promise(function(resolve){setTimeout(resolve,ms)})}
async function geocode(query){
 var cache={};try{cache=JSON.parse(localStorage.getItem(STORE.geo)||"{}")}catch(e){}
 var key=query.trim().toLowerCase();if(cache[key])return cache[key];
 var delay=Math.max(0,1100-(Date.now()-lastGeoRequest));if(delay)await wait(delay);
 lastGeoRequest=Date.now();
 var url="https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=in&q="+encodeURIComponent(query);
 var response=await fetch(url,{headers:{"Accept":"application/json"}});
 if(!response.ok)throw Error("OpenStreetMap location search unavailable ("+response.status+"). Try again later.");
 var data=await response.json();if(!data.length)throw Error('Could not find "'+query+'". Try a nearby public landmark.');
 var place={lat:Number(data[0].lat),lon:Number(data[0].lon)};
 cache[key]=place;try{localStorage.setItem(STORE.geo,JSON.stringify(cache))}catch(e){}
 return place;
}
function getHour(){return new Date().getHours()}
function baselineFare(vehicle,distance,duration,city,hour){
 var isHyd=/hyderabad|telangana/i.test(city||"");
 if(!isHyd)return null;
 if(vehicle==="auto"){
  var autoFare=30+Math.max(0,distance-1.6)*14;
  if(hour>=23||hour<5)autoFare*=1.5;
  return{amount:autoFare,source:"Telangana notified auto-meter reference",margin:.32};
 }
 if(vehicle==="bike"){
  return{amount:73*(duration/19),source:"Uber Hyderabad Bike public average used as a shared market anchor",margin:.38};
 }
 if(vehicle==="car"){
  return{amount:286*(duration/35),source:"Uber Hyderabad Go public average used as a shared market anchor",margin:.38};
 }
 return null;
}
function median(values){
 var sorted=values.slice().sort(function(a,b){return a-b});
 if(!sorted.length)return 1;
 var mid=Math.floor(sorted.length/2);
 return sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
}
function calibration(provider,vehicle,city){
 var c=(city||"").trim().toLowerCase();
 var all=getObservations().filter(function(o){
  return o.provider===provider&&o.vehicle===vehicle&&(o.city||"").trim().toLowerCase()===c;
 }).slice(-60);
 var ratios=all.map(function(o){return Number(o.multiplier)}).filter(function(v){return Number.isFinite(v)&&v>0});
 var factor=ratios.length?median(ratios):1;
 var mad=ratios.length?median(ratios.map(function(v){return Math.abs(v-factor)})):0;
 var minimumMargin=.38;if(ratios.length>=15)minimumMargin=.14;else if(ratios.length>=8)minimumMargin=.18;else if(ratios.length>=3)minimumMargin=.24;else if(ratios.length>0)minimumMargin=.30;
 var spread=ratios.length?Math.min(.42,1.4826*mad/Math.max(.1,factor)):0;
 return{count:all.length,factor:factor,margin:Math.max(minimumMargin,spread)};
}
function predictionFor(provider,vehicle,city,route){
 var base=baselineFare(vehicle,route.distance_km,route.duration_minutes,city,getHour());
 var learned=calibration(provider,vehicle,city);
 var anchor=base?base.amount:0;
 if(!base){
  var obs=getObservations().filter(function(o){return o.provider===provider&&o.vehicle===vehicle&&(o.city||"").trim().toLowerCase()===(city||"").trim().toLowerCase()&&Number(o.amount)>0;});
  if(!obs.length)return null;
  var perKm=median(obs.map(function(o){return Number(o.amount)/Math.max(.5,Number(o.distance_km))}));
  var perMin=median(obs.map(function(o){return Number(o.amount)/Math.max(1,Number(o.duration_minutes))}));
  anchor=(perKm*route.distance_km*.5)+(perMin*route.duration_minutes*.5);
  base={source:"Your saved local observations",margin:.30};
 }
 var mid=anchor*learned.factor;
 var margin=learned.count>0?learned.margin:base.margin;
 var low=Math.max(1,Math.round(mid*(1-margin)));
 var high=Math.max(low,Math.ceil(mid*(1+margin)));
 var confidence=learned.count===0?"Public reference only · low confidence":learned.count<3?learned.count+" local quote(s) · very low confidence":learned.count<8?learned.count+" local quotes · learning":learned.count<15?learned.count+" local quotes · improving":learned.count+" local quotes · calibrated on this browser";
 return{low:low,high:high,mid:Math.round(mid),factor:learned.factor,count:learned.count,confidence:confidence,source:base.source,margin:margin};
}
function renderPredictions(){
 if(!currentRoute)return;
 var city=$("#city").value.trim(),vehicle=$("#vehicle-class").value;
 $$(".ride-entry").forEach(function(card){
  var p=predictionFor(card.dataset.provider,vehicle,city,currentRoute),value=$(".prediction-value",card),confidence=$(".prediction-confidence",card);
  if(!p){value.textContent="Not enough local data";confidence.textContent="Add a verified quote to start this city/category model.";return}
  value.textContent="₹"+p.low+"–₹"+p.high;
  confidence.textContent=(p.count?"Provider calibrated · ":"Shared reference · ")+p.confidence;
 });
}
async function calculateRoute(){
 var from=$("#pickup").value.trim(),to=$("#destination").value.trim();
 if(!from||!to)throw Error("Enter both pickup and destination first.");
 $("#route-button").disabled=true;$("#route-button").textContent="Finding locations…";$("#route-status").textContent="Searching OpenStreetMap…";
 try{
  var p1=await geocode(from),p2=await geocode(to);
  $("#route-button").textContent="Calculating road route…";
  var url="https://router.project-osrm.org/route/v1/driving/"+p1.lon+","+p1.lat+";"+p2.lon+","+p2.lat+"?overview=false&alternatives=false&steps=false";
  var response=await fetch(url);if(!response.ok)throw Error("Routing service unavailable ("+response.status+"). Retry shortly.");
  var data=await response.json();if(data.code!=="Ok"||!data.routes||!data.routes.length)throw Error("No drivable route found. Check the locations.");
  var route=data.routes[0],km=Math.round(route.distance/100)/10,mins=Math.max(1,Math.round(route.duration/60));
  currentRoute={distance_km:km,duration_minutes:mins,source:"OpenStreetMap + OSRM"};
  $$(".duration-input").forEach(function(input){input.value=mins});
  $("#route-status").textContent=km+" km road distance · about "+mins+" min estimated driving time";
  $("#route-status").classList.add("route-ready");
  renderPredictions();
  notify("Route calculated. Fare prediction ranges are ready below.");
 }finally{$("#route-button").disabled=false;$("#route-button").textContent="↗ Calculate route & estimate fares"}
}
function saveVerifiedObservations(){
 if(!$("#save-observations").checked)return 0;
 var vehicle=$("#vehicle-class").value,city=$("#city").value.trim(),hour=getHour(),stored=getObservations(),added=0;
 $$(".ride-entry").forEach(function(card){
  var fare=Number($(".fare-input",card).value);
  if(!(fare>0))return;
  var base=baselineFare(vehicle,currentRoute.distance_km,currentRoute.duration_minutes,city,hour);
  var ratio=base&&base.amount>0?fare/base.amount:null;
  stored.push({provider:card.dataset.provider,vehicle:vehicle,city:city,amount:fare,distance_km:currentRoute.distance_km,duration_minutes:currentRoute.duration_minutes,hour:hour,multiplier:ratio,created_at:Date.now()});
  added++;
 });
 if(added)localStorage.setItem(STORE.observations,JSON.stringify(stored.slice(-500)));
 return added;
}
function buildOptions(){
 if(!currentRoute)throw Error("Calculate the route before estimating fares.");
 var vehicle=$("#vehicle-class").value,city=$("#city").value.trim();
 return $$(".ride-entry").map(function(card,i){
  var predicted=predictionFor(card.dataset.provider,vehicle,city,currentRoute);
  var observed=Number($(".fare-input",card).value);
  var etaText=$(".pickup-input",card).value;
  if(!predicted&&!(observed>0))return null;
  var price=observed>0?observed:(predicted?predicted.mid:null);
  if(!(price>0))return null;
  return{id:"ride-"+i,provider:card.dataset.provider,vehicle:vehicle,city:city,fare:price,predicted:predicted,observedFare:observed>0?observed:null,pickup_eta_minutes:etaText===""?null:Number(etaText),trip_duration_minutes:currentRoute.duration_minutes,ride_type:vehicle};
 }).filter(Boolean);
}
function localRank(rides,priority,budget){
 var fares=rides.map(function(r){return r.fare}),etas=rides.filter(function(r){return r.pickup_eta_minutes!==null}).map(function(r){return r.pickup_eta_minutes});
 var minFare=Math.min.apply(null,fares),maxFare=Math.max.apply(null,fares),minEta=etas.length?Math.min.apply(null,etas):0,maxEta=etas.length?Math.max.apply(null,etas):0;
 var useEta=etas.length===rides.length&&rides.length>=2&&priority!=="cheapest";
 var weights=priority==="cheapest"?{fare:1,eta:0}:priority==="fastest"?(useEta?{fare:.2,eta:.8}:{fare:1,eta:0}):(useEta?{fare:.65,eta:.35}:{fare:1,eta:0});
 var ranked=rides.map(function(r){
  var fareScore=maxFare===minFare?1:1-(r.fare-minFare)/(maxFare-minFare);
  var etaScore=!useEta||r.pickup_eta_minutes===null?0:(maxEta===minEta?1:1-(r.pickup_eta_minutes-minEta)/(maxEta-minEta));
  var penalty=(budget&&r.fare>budget)?0.35:0;
  return Object.assign({},r,{score:weights.fare*fareScore+weights.eta*etaScore-penalty,overBudget:!!(budget&&r.fare>budget)});
 }).sort(function(a,b){return b.score-a.score});
 var best=ranked[0],reasons=["Price used: ₹"+best.fare,best.pickup_eta_minutes===null?"Pickup ETA not supplied":best.pickup_eta_minutes+" min pickup ETA",best.overBudget?"Above your ₹"+budget+" budget":"Within your budget"];
 return{ranked:ranked,best:best,usedEta:useEta,reasons:reasons};
}

function communityClientToken(){
 var token="";
 try{token=localStorage.getItem(STORE.communityClient)||""}catch(e){}
 if(!token){
  token=window.crypto&&typeof window.crypto.randomUUID==="function"?window.crypto.randomUUID():"sr-"+Date.now()+"-"+Math.random().toString(36).slice(2)+"-"+Math.random().toString(36).slice(2);
  try{localStorage.setItem(STORE.communityClient,token)}catch(e){}
 }
 return token;
}
function communityRequest(params){
 return new Promise(function(resolve,reject){
  if(!COMMUNITY_API_URL){reject(Error("Shared confirmations are not connected yet."));return;}
  var callback="__smartride_"+Date.now()+"_"+Math.floor(Math.random()*1000000);
  var query=Object.assign({},params,{callback:callback});
  var url=COMMUNITY_API_URL+(COMMUNITY_API_URL.indexOf("?")===-1?"?":"&")+Object.keys(query).map(function(key){return encodeURIComponent(key)+"="+encodeURIComponent(query[key]==null?"":String(query[key]))}).join("&");
  var script=document.createElement("script"),timer,finished=false;
  function cleanup(){
   if(finished)return;finished=true;clearTimeout(timer);
   try{delete window[callback]}catch(e){window[callback]=undefined}
   if(script.parentNode)script.parentNode.removeChild(script);
  }
  window[callback]=function(data){cleanup();resolve(data)};
  script.onerror=function(){cleanup();reject(Error("Could not reach the community confirmation service."))};
  timer=setTimeout(function(){cleanup();reject(Error("Community confirmation request timed out."))},15000);
  script.src=url;document.head.appendChild(script);
 });
}
function communityCountLabel(count){
 return count+" "+(count===1?"person has":"people have")+" confirmed a matching quote";
}
function initCommunityConfirmations(){
 $(".community-confirm").forEach(function(button){
  var status=$(".community-count",button.parentNode),quote;
  try{quote=JSON.parse(button.getAttribute("data-quote")||"{}")}catch(e){button.disabled=true;status.textContent="Confirmation details unavailable";return;}
  if(!COMMUNITY_API_URL){button.disabled=true;status.textContent="Shared counter needs one-time setup";return;}
  button.disabled=true;status.textContent="Checking shared confirmations…";
  communityRequest(Object.assign({action:"count",token:communityClientToken()},quote)).then(function(data){
   if(!data||!data.ok)throw Error(data&&data.error||"Could not load confirmations.");
   status.textContent=communityCountLabel(Number(data.count)||0)+(data.alreadyConfirmed?" · You confirmed this":"");
   if(data.alreadyConfirmed){button.textContent="✓ Already confirmed";button.disabled=true;}
   else button.disabled=false;
  }).catch(function(){
   status.textContent="Community count unavailable";
   button.disabled=false;
  });
  button.addEventListener("click",function(){
   if(button.disabled)return;
   button.disabled=true;status.textContent="Saving your confirmation…";
   communityRequest(Object.assign({action:"confirm",token:communityClientToken()},quote)).then(function(data){
    if(!data||!data.ok)throw Error(data&&data.error||"Confirmation could not be saved.");
    status.textContent=communityCountLabel(Number(data.count)||0)+(data.alreadyConfirmed?" · You confirmed this":" · Thanks for confirming!");
    button.textContent=data.alreadyConfirmed?"✓ Already confirmed":"✓ Confirmed by you";
    button.disabled=true;
   }).catch(function(error){
    status.textContent=error.message||"Could not save confirmation.";
    button.disabled=false;
   });
  });
 });
}

function showResult(result,payload){
 var winner=result.best;
 var rows=result.ranked.map(function(r,index){
  var range=r.predicted?"₹"+r.predicted.low+"–₹"+r.predicted.high:"Not available";
  var source=r.observedFare?"App quote entered":r.predicted?(r.predicted.count?"Locally calibrated":"Public reference"):"App quote";
  var confidence=r.predicted?r.predicted.confidence:"No model range";
  var community=r.observedFare?'<div class="community-confirmation"><span class="community-count">Checking shared confirmations…</span><button type="button" class="community-confirm" data-quote="'+esc(JSON.stringify({provider:r.provider,vehicle:r.vehicle,city:r.city,amount:r.observedFare,distance_km:payload.route.distance_km,duration_minutes:r.trip_duration_minutes}))+'">I confirmed the amount and it is correct</button><small>Only confirm after checking the fare in the provider app.</small></div>':'<span class="community-empty">Enter and check an actual app fare to confirm it.</span>';
  return '<tr class="'+(r.id===winner.id?"best-row":"")+'"><td>'+(index+1)+'</td><td>'+esc(r.provider)+(r.id===winner.id?" ★":"")+'</td><td>'+range+'</td><td>₹'+r.fare+'</td><td>'+(r.pickup_eta_minutes===null?"—":r.pickup_eta_minutes+" min")+'</td><td>'+esc(source)+'</td><td>'+esc(confidence)+'</td><td>'+community+'</td></tr>';
 }).join("");
 var reasons=result.reasons.map(function(x){return '<span class="reason-chip">'+esc(x)+'</span>'}).join("");
 var warnings=result.usedEta?"Pickup ETAs were supplied for multiple providers; both fare and pickup time affect ranking.":"Pickup ETA data is missing or incomplete, so ranking is price-led.";
 $("#result-source").textContent="SMART RIDE FARE INTELLIGENCE";
 $("#recommendation-card").innerHTML='<article class="recommendation-card"><small>TOP MATCH · LOCAL FARE MODEL</small><h3>'+esc(winner.provider)+' · ₹'+winner.fare+'</h3><p>'+esc(result.usedEta?"Price and pickup ETA were considered.":"Pickup times were not available for a full time comparison.")+'</p>'+reasons+'</article><div class="table-wrap"><table class="comparison-table"><thead><tr><th>RANK</th><th>PROVIDER</th><th>PREDICTED RANGE</th><th>PRICE USED</th><th>PICKUP ETA</th><th>BASIS</th><th>CONFIDENCE</th><th>COMMUNITY CONFIRMATIONS</th></tr></thead><tbody>'+rows+'</tbody></table></div><p class="disclaimer">'+esc(warnings)+'</p><p class="disclaimer">Predictions are not live app quotes. Bike and car starting anchors use published Uber Hyderabad averages as broad market references, not Ola/Rapido tariffs. Auto uses the Telangana notified meter tariff as a reference, not a guaranteed app fare. Provider multipliers improve only from verified quotes saved on this browser.</p><p class="disclaimer">Route time is a generic OpenStreetMap/OSRM estimate, not live traffic or provider ETA. Confirm the displayed fare and ride availability with the provider.</p>';
 $("#results-section").classList.remove("hidden");
 initCommunityConfirmations();
 localStorage.setItem(STORE.history,JSON.stringify([{from:payload.pickup,to:payload.destination,provider:winner.provider,fare:winner.observedFare||winner.fare}].concat(getHistory()).slice(0,8)));
 renderHistory();$("#results-section").scrollIntoView({behavior:"smooth",block:"start"});
}
$("#route-button").addEventListener("click",async function(){try{await calculateRoute()}catch(err){$("#route-status").textContent=err.message;notify(err.message)}});
$("#vehicle-class").addEventListener("change",renderPredictions);
$("#city").addEventListener("change",renderPredictions);
$("#compare-form").addEventListener("submit",function(e){
 e.preventDefault();
 if(!currentRoute){notify("Calculate the route first.");return;}
 var added=saveVerifiedObservations();
 renderPredictions();
 var rides;
 try{rides=buildOptions()}catch(err){notify(err.message);return;}
 if(!rides.length){notify("No estimates available yet. Enter at least one verified app fare to start.");return;}
 var payload={pickup:$("#pickup").value.trim(),destination:$("#destination").value.trim(),route:currentRoute,rides:rides,priority:$("#priority").value,budget:$("#budget").value?Number($("#budget").value):null};
 var btn=$("#compare-button");btn.disabled=true;btn.textContent="Scoring fare estimates…";
 try{
  var result=localRank(rides,payload.priority,payload.budget);
  showResult(result,payload);
  notify(added?added+" verified quote(s) saved to improve this browser's model.":"SmartRide comparison ready.");
 }catch(err){notify(err.message||"Could not compare estimates.");}
 finally{btn.disabled=false;btn.textContent="Compare predicted fares";}
});
$("#clear-history").addEventListener("click",function(){localStorage.removeItem(STORE.history);renderHistory();notify("Comparison history cleared.")});
$("#clear-learned-data").addEventListener("click",function(){localStorage.removeItem(STORE.observations);renderPredictions();notify("Saved fare calibration data cleared.")});
["#pickup","#destination"].forEach(function(selector){$(selector).addEventListener("change",function(){
 currentRoute=null;$$(".duration-input").forEach(function(input){input.value=""});
 $("#route-status").textContent="Locations changed. Calculate the route again.";
 $("#route-status").classList.remove("route-ready");
 $$(".prediction-value").forEach(function(el){el.textContent="Calculate route first"});
 $$(".prediction-confidence").forEach(function(el){el.textContent="Waiting for route"});
 });});
renderHistory();
