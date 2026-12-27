import {supabaseAdmin} from '@/integrations/supabase/client.server';
import {countryCode,validCoordinates,type Coordinates} from './coordinate-resolution';
import {nominatimLookup} from './nominatim';
import {findOssetiaPlace,fromRows,OSSETIA_VIEWBOX,usesOssetiaPlaces,type OssetiaPlace} from './ossetia-places';
import {canonicalCountry} from './place-suggest';

/** Координаты центра города: справочник мест Осетии, кэш city_geocodes, затем OpenStreetMap (Nominatim), Google — запасной, только при заданном ключе. */
export async function cityCoordinates(country:string,city:string|null){return (await cityCoordinatesWithSource(country,city)).coords;}

let ossetia:{at:number;places:OssetiaPlace[]}|null=null;
/** Справочник мест Осетии из таблицы ossetia_places; держим в памяти 10 минут. */
export async function ossetiaPlaces(){
 if(ossetia&&Date.now()-ossetia.at<600_000)return ossetia.places;
 // Сервер отдаёт не больше 1000 строк за запрос, а мест больше: читаем страницами.
 const all:Parameters<typeof fromRows>[0][number][]=[];
 for(let from=0;;from+=1000){
  const rows=await supabaseAdmin.from('ossetia_places').select('name,aliases,latitude,longitude,kind,region,sources').order('id').range(from,from+999);
  if(rows.error){console.error('ossetia_places read failed',rows.error.code);return ossetia?.places??[];}
  all.push(...rows.data);
  if(rows.data.length<1000)break;
 }
 ossetia={at:Date.now(),places:fromRows(all)};return ossetia.places;
}

/** То же, плюс откуда взято: из кэша и справочника запрос к внешнему сервису не уходил и паузы не требует. */
export async function cityCoordinatesWithSource(country:string,city:string|null):Promise<{coords:Coordinates;cached:boolean}>{
 const canonical=canonicalCountry(country);
 if(city?.trim()&&usesOssetiaPlaces(canonical)){
  const found=findOssetiaPlace(await ossetiaPlaces(),canonical,city);
  if(found.status==='found')return {coords:found.coords,cached:true};
  // Тёзки в справочнике: какое из сёл, решает модератор, Nominatim тут тоже угадал бы.
  if(found.status==='ambiguous')throw new Error('Не найден центр города: в Осетии несколько мест с таким названием, нужна точка вручную.');
 }
 const locationKey=`${country.trim().toLowerCase()}|${(city??'').trim().toLowerCase()}`;
 const cached=await supabaseAdmin.from('city_geocodes').select('latitude,longitude').eq('location_key',locationKey).maybeSingle();if(validCoordinates(cached.data))return {coords:cached.data,cached:true};
 let coords:Coordinates|null=null;let failure:Error|null=null;
 // Южная Осетия: без страны, внутри рамки Осетии (в OSM она часть Грузии, «Южная Осетия, Цхинвал» не находится).
 const viewbox=canonical==='Южная Осетия'&&city?.trim()?OSSETIA_VIEWBOX:undefined;
 try{coords=await nominatimLookup(country,city,fetch,viewbox?{viewbox}:{});}catch(e){failure=e instanceof Error?e:new Error('Сервис координат недоступен');}
 if(!coords&&!viewbox&&process.env['GOOGLE_MAPS_API_KEY']){
  try{coords=await googleLookup(country,city,process.env['GOOGLE_MAPS_API_KEY']);failure=null;}catch(e){failure=failure??(e instanceof Error?e:new Error('Сервис координат недоступен'));}
 }
 if(!coords){if(failure)throw failure;throw new Error('Не найден центр города или страны. Проверьте название.');}
 const saved=await supabaseAdmin.from('city_geocodes').upsert({location_key:locationKey,...coords});if(saved.error)console.error('City coordinate cache write failed',saved.error.code);
 return {coords,cached:false};
}

/** Google Geocoding: null — не найдено, исключение — сбой сервиса или ключа. */
async function googleLookup(country:string,city:string|null,key:string):Promise<Coordinates|null>{
 const query=new URLSearchParams({components:`country:${countryCode(country)??country}${city?`|locality:${city}`:''}`,language:'ru'});
 // На Lovable запрос идёт через их шлюз коннекторов, на своём хостинге — напрямую в Google с серверным ключом.
 const lovableAuth=process.env['LOVABLE_API_KEY'];
 const response=lovableAuth
  ?await fetch(`https://connector-gateway.lovable.dev/google_maps/maps/api/geocode/json?${query}`,{headers:{Authorization:`Bearer ${lovableAuth}`,'X-Connection-Api-Key':key},signal:AbortSignal.timeout(5000)})
  :await fetch(`https://maps.googleapis.com/maps/api/geocode/json?${query}&key=${encodeURIComponent(key)}`,{signal:AbortSignal.timeout(5000)});
 if(!response.ok){const body=await response.text();console.error(`Geocoding failed [${response.status}]: ${body}`);throw new Error('Сервис координат недоступен');}
 const body=await response.json() as {status?:string;error_message?:string;results?:{types:string[];geometry:{location:{lat:number;lng:number}}}[]};
 // REQUEST_DENIED, OVER_QUERY_LIMIT и т.п. — сбой сервиса, а не «место не найдено».
 if(body.status&&body.status!=='OK'&&body.status!=='ZERO_RESULTS'){console.error(`Geocoding status ${body.status}: ${body.error_message??''}`);throw new Error('Сервис координат недоступен');}
 const result=body.results?.find(r=>r.types.includes(city?'locality':'country'));if(!result)return null;
 const coords={latitude:result.geometry.location.lat,longitude:result.geometry.location.lng};
 return validCoordinates(coords)?coords:null;
}
