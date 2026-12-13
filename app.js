var STORE={history:"smartride.history.v1",geo:"smartride.geocode.v1"};
var currentRoute=null,lastGeoRequest=0;
function $(s,r){return (r||document).querySelector(s)}
function $$(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
function notify(m){var e=$("#toast");e.textContent=m;e.classList.add("show");clearTimeout(notify.t);notify.t=setTimeout(function(){e.classList.remove("show")},3500)}
function esc(v){return String(v==null?"":v).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function getHistory(){try{var x=JSON.parse(localStorage.getItem(STORE.history)||"[]");return Array.isArray(x)?x:[]}catch(e){return []}}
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
  notify("Route calculated. Enter the fares and pickup ETAs shown by the providers.");
 }finally{$("#route-button").disabled=false;$("#route-button").textContent="↗ Calculate real route"}
}
function readRides(){
 if(!currentRoute)throw Error("Calculate the route before comparing quotes.");
 return $$(".ride-entry").map(function(card,i){
  var fare=$(".fare-input",card).value,eta=$(".pickup-input",card).value,type=$(".type-input",card).value.trim();
  if(!fare&&!eta&&!type)return null;
  if(!(Number(fare)>0)||eta===""||!(Number(eta)>=0))throw Error("Enter a valid fare and pickup ETA for "+card.dataset.provider+".");
  return{id:"ride-"+i,provider:card.dataset.provider,fare:Number(fare),pickup_eta_minutes:Number(eta),trip_duration_minutes:currentRoute.duration_minutes,ride_type:type||"Not specified"};
 }).filter(Boolean);
}
function localRank(rides,priority,budget){
 var fares=rides.map(function(r){return r.fare}),etas=rides.map(function(r){return r.pickup_eta_minutes});
 var minFare=Math.min.apply(null,fares),maxFare=Math.max.apply(null,fares),minEta=Math.min.apply(null,etas),maxEta=Math.max.apply(null,etas);
 var weights=priority==="cheapest"?{fare:.85,eta:.15}:priority==="fastest"?{fare:.2,eta:.8}:{fare:.65,eta:.35};
 var ranked=rides.map(function(r){
  var fareScore=maxFare===minFare?1:1-(r.fare-minFare)/(maxFare-minFare);
  var etaScore=maxEta===minEta?1:1-(r.pickup_eta_minutes-minEta)/(maxEta-minEta);
  var budgetPenalty=(budget&&r.fare>budget)?0.35:0;
  var score=weights.fare*fareScore+weights.eta*etaScore-budgetPenalty;
  return Object.assign({},r,{score:score,fareScore:fareScore,etaScore:etaScore,overBudget:!!(budget&&r.fare>budget)});
 }).sort(function(a,b){return b.score-a.score});
 var best=ranked[0],reasons=["Fare: ₹"+best.fare,best.pickup_eta_minutes+" min pickup ETA",best.overBudget?"Above your ₹"+budget+" budget":"Within your budget"];
 if(priority==="fastest")reasons[0]="Pickup time is weighted most heavily";
 return{recommended_ride_id:best.id,ranked:ranked,summary:best.provider+" ranks highest for your "+(priority==="fastest"?"fastest pickup":priority==="cheapest"?"lowest-cost":"best-value")+" preference based on the quotes entered.",reasons:reasons};
}
function showResult(result,payload){
 var winner=payload.rides.filter(function(r){return r.id===result.recommended_ride_id})[0]||payload.rides[0];
 var rows=result.ranked.map(function(r,index){
  return '<tr class="'+(r.id===winner.id?"best-row":"")+'"><td>'+(index+1)+'</td><td>'+esc(r.provider)+(r.id===winner.id?" ★":"")+'</td><td>₹'+r.fare+'</td><td>'+r.pickup_eta_minutes+' min</td><td>'+r.trip_duration_minutes+' min</td><td>'+esc(r.ride_type)+'</td></tr>';
 }).join("");
 var reasons=result.reasons.map(function(x){return '<span class="reason-chip">'+esc(x)+'</span>'}).join("");
 $("#result-source").textContent="SMART RIDE DECISION ENGINE";
 $("#recommendation-card").innerHTML='<article class="recommendation-card"><small>SMART PICK · LOCAL SCORE</small><h3>'+esc(winner.provider)+' · ₹'+winner.fare+'</h3><p>'+esc(result.summary)+'</p>'+reasons+'</article><div class="table-wrap"><table class="comparison-table"><thead><tr><th>RANK</th><th>PROVIDER</th><th>FARE</th><th>PICKUP ETA</th><th>ROUTE TIME</th><th>RIDE TYPE</th></tr></thead><tbody>'+rows+'</tbody></table></div><p class="disclaimer">Decision based only on the fares and pickup ETAs entered here. SmartRide does not sign in to provider accounts or read their private screens. Route time is a general OpenStreetMap/OSRM estimate, not live traffic or a provider ETA. Verify availability and final price with the provider.</p><p class="disclaimer">Location and route services: © OpenStreetMap contributors; routing by OSRM.</p>';
 $("#results-section").classList.remove("hidden");
 localStorage.setItem(STORE.history,JSON.stringify([{from:payload.pickup,to:payload.destination,provider:winner.provider,fare:winner.fare}].concat(getHistory()).slice(0,8)));
 renderHistory();$("#results-section").scrollIntoView({behavior:"smooth",block:"start"});
}
$("#route-button").addEventListener("click",async function(){try{await calculateRoute()}catch(err){$("#route-status").textContent=err.message;notify(err.message)}});
$("#compare-form").addEventListener("submit",function(e){
 e.preventDefault();var rides;
 try{rides=readRides()}catch(err){notify(err.message);return}
 if(!rides.length){notify("Enter at least one provider fare and pickup ETA.");return}
 var payload={pickup:$("#pickup").value.trim(),destination:$("#destination").value.trim(),budget:$("#budget").value?Number($("#budget").value):null,priority:$("#priority").value,route:currentRoute,rides:rides};
 var btn=$("#compare-button");btn.disabled=true;btn.textContent="Comparing quotes…";
 try{showResult(localRank(rides,payload.priority,payload.budget),payload);notify("SmartRide comparison ready.")}catch(err){notify(err.message||"Could not compare quotes.")}finally{btn.disabled=false;btn.textContent="Find my best ride";}
});
$("#clear-history").addEventListener("click",function(){localStorage.removeItem(STORE.history);renderHistory();notify("Local history cleared.")});
["#pickup","#destination"].forEach(function(selector){$(selector).addEventListener("change",function(){
 currentRoute=null;$$(".duration-input").forEach(function(input){input.value=""});
 $("#route-status").textContent="Locations changed. Calculate the route again.";
 $("#route-status").classList.remove("route-ready");
});});
renderHistory();
