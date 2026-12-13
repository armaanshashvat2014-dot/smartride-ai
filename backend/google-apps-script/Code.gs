/**
 * SmartRide AI — shared community fare confirmations.
 *
 * This public endpoint stores only provider, vehicle category, city, fare,
 * rounded trip distance/time buckets, timestamp, and one-way anonymous token hashes.
 * Pickup/destination names and account data are never sent to this service.
 *
 * Setup:
 * 1. Create a Google Apps Script project and paste this file.
 * 2. Run setup() once from the editor and authorize it.
 * 3. Deploy > New deployment > Web app; execute as you; access: Anyone.
 * 4. Copy the /exec URL into COMMUNITY_API_URL in app.js.
 */
var SHEET_PROPERTY = "SMART_RIDE_CONFIRMATIONS_SHEET_ID";
var SHEET_NAME = "confirmations";
var HEADERS = ["created_at","quote_key","provider","vehicle","city","fare_inr","distance_bucket_km","duration_bucket_min","browser_hash","vote_hash"];

function setup() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty(SHEET_PROPERTY);
  if (!id) {
    var spreadsheet = SpreadsheetApp.create("SmartRide AI — Community Fare Confirmations");
    id = spreadsheet.getId();
    props.setProperty(SHEET_PROPERTY, id);
  }
  var ss = SpreadsheetApp.openById(id);
  var sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
  }
  Logger.log("SmartRide confirmation sheet created: " + ss.getUrl());
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  var callback = String(p.callback || "");
  try {
    var action = String(p.action || "");
    if (action !== "count" && action !== "confirm") throw new Error("Unsupported action.");
    var quote = normalizeQuote_(p);
    var token = String(p.token || "");
    if (!/^[A-Za-z0-9_-]{20,120}$/.test(token)) throw new Error("Anonymous browser token is missing or invalid.");
    var browserHash = digest_(token);
    var voteHash = digest_(token + "|" + quote.key);
    var sheet = getSheet_();
    var rows = readRows_(sheet);
    var count = countForKey_(rows, quote.key);
    var already = rows.some(function(row) { return String(row[1]) === quote.key && String(row[9]) === voteHash; });

    if (action === "count") {
      return respond_({ok:true,count:count,alreadyConfirmed:already}, callback);
    }

    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      rows = readRows_(sheet);
      already = rows.some(function(row) { return String(row[1]) === quote.key && String(row[9]) === voteHash; });
      if (already) return respond_({ok:true,count:countForKey_(rows,quote.key),alreadyConfirmed:true}, callback);
      var now = new Date();
      var recentFromBrowser = rows.filter(function(row) {
        return String(row[8]) === browserHash && row[0] instanceof Date && (now.getTime() - row[0].getTime()) < 24*60*60*1000;
      }).length;
      if (recentFromBrowser >= 12) throw new Error("This browser has reached its daily confirmation limit.");
      sheet.appendRow([now,quote.key,quote.provider,quote.vehicle,quote.city,quote.amount,quote.distanceBucket,quote.durationBucket,browserHash,voteHash]);
      rows = readRows_(sheet);
      return respond_({ok:true,count:countForKey_(rows,quote.key),alreadyConfirmed:false}, callback);
    } finally {
      lock.releaseLock();
    }
  } catch (error) {
    return respond_({ok:false,error:String(error && error.message || error)}, callback);
  }
}

function normalizeQuote_(p) {
  var provider = String(p.provider || "");
  var vehicle = String(p.vehicle || "");
  var city = String(p.city || "").trim().replace(/\s+/g," ");
  var amount = Number(p.amount);
  var distance = Number(p.distance_km);
  var duration = Number(p.duration_minutes);
  if (["Uber","Ola","Rapido"].indexOf(provider) === -1) throw new Error("Unknown ride provider.");
  if (["auto","bike","car"].indexOf(vehicle) === -1) throw new Error("Unknown vehicle category.");
  if (!/^[A-Za-z][A-Za-z .'-]{1,39}$/.test(city)) throw new Error("Enter a city name only; do not enter a street or address.");
  if (!Number.isFinite(amount) || amount < 1 || amount > 100000) throw new Error("Fare is outside the accepted range.");
  if (!Number.isFinite(distance) || distance < 0.2 || distance > 300) throw new Error("Trip distance is outside the accepted range.");
  if (!Number.isFinite(duration) || duration < 1 || duration > 600) throw new Error("Trip duration is outside the accepted range.");
  amount = Math.round(amount);
  var distanceBucket = Math.max(0.5,Math.round(distance*2)/2);
  var durationBucket = Math.max(5,Math.round(duration/5)*5);
  city = city.toLowerCase();
  var key = [provider,vehicle,city,amount,distanceBucket,durationBucket].join("|");
  return {provider:provider,vehicle:vehicle,city:city,amount:amount,distanceBucket:distanceBucket,durationBucket:durationBucket,key:key};
}

function getSheet_() {
  var id = PropertiesService.getScriptProperties().getProperty(SHEET_PROPERTY);
  if (!id) throw new Error("The service has not been initialized. Run setup() in Apps Script first.");
  var sheet = SpreadsheetApp.openById(id).getSheetByName(SHEET_NAME);
  if (!sheet || sheet.getLastRow() < 1) throw new Error("The confirmations sheet is not initialized. Run setup() first.");
  return sheet;
}

function readRows_(sheet) {
  var last = sheet.getLastRow();
  return last < 2 ? [] : sheet.getRange(2,1,last-1,HEADERS.length).getValues();
}

function countForKey_(rows,key) {
  return rows.filter(function(row) { return String(row[1]) === key; }).length;
}

function digest_(value) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,value,Utilities.Charset.UTF_8);
  return bytes.map(function(b) { var n = (b + 256) % 256; return ("0" + n.toString(16)).slice(-2); }).join("");
}

function respond_(payload,callback) {
  var json = JSON.stringify(payload);
  if (callback && /^__smartride_[A-Za-z0-9_]+$/.test(callback)) {
    return ContentService.createTextOutput(callback + "(" + json + ");").setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}
