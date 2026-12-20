// MD-FILTER-01: public geographic filter vocabulary, independent of snapshot coverage.
export const CITY_GROUPS=Object.freeze({
 north:Object.freeze(['台北市','新北市','基隆市','桃園市','新竹市','新竹縣']),
 central:Object.freeze(['苗栗縣','台中市','彰化縣','南投縣','雲林縣']),
 south:Object.freeze(['嘉義市','嘉義縣','台南市','高雄市','屏東縣']),
 east:Object.freeze(['宜蘭縣','花蓮縣','台東縣']),
 islands:Object.freeze(['澎湖縣','金門縣','連江縣'])
});
export const CITIES=Object.freeze(Object.values(CITY_GROUPS).flat());
export const normalizeCity=value=>typeof value==='string'?value.trim().replace(/臺/g,'台'):'';
export function matchesGeography(location,params){
 const regions=params.getAll('region'),cities=params.getAll('city').map(normalizeCity);
 return (!regions.length||regions.includes(location.region))&&(!cities.length||cities.includes(normalizeCity(location.city)));
}
export function selectedCities(params){
 const regions=params.getAll('region'),cities=params.getAll('city').map(normalizeCity);
 return CITIES.filter(city=>(!cities.length||cities.includes(city))&&(!regions.length||regions.some(region=>CITY_GROUPS[region]?.includes(city)))&&(cities.length||regions.length));
}
