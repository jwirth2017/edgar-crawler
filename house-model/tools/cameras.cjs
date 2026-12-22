// plan coords: eye/look [x, y], z = eye height; hour = solar time; fov vertical deg; shift = lens rise (fraction of half-height)
const ext=(e,z,l,fov,shift,hour,ph=1,tz)=>({e,z,l,fov,shift,hour,ph,tz});
const inn=(at,look,fov,shift,hour,level='main')=>({at,look,fov,shift,hour,level});
module.exports={
 arrowhead:{ '1-front':ext([26,122],4,[26,36],38,.32,6.6), '2-three-quarter':ext([-46,124],4.2,[34,30],34,.36,18.95), '3-backyard-sunset':ext([50,-104],-5.5,[50,0],42,.3,18.7,2),
  '4-aerial':ext([-85,140],70,[30,10],42,0,9,2,0), '5-entry':inn([17,34],[29,22],62,.1,9), '6-kitchen':inn([31,16],[17,2],62,0,9), '7-living':inn([36,23.5],[47,35],62,0,9), '8-primary':inn([74,17],[88,4],62,0,9)},
 farmhouse:{ '1-front':ext([26,122],4,[26,36],38,.25,6.6), '2-three-quarter':ext([-40,104],4.2,[28,30],38,.25,5.75), '3-backyard-sunset':ext([26,-104],-5.5,[26,0],42,.3,18.7,2),
  '4-aerial':ext([-85,140],70,[30,10],42,0,9,2,0), '5-entry':inn([26,33],[26,0],62,.1,9), '6-kitchen':inn([26,17],[16,1],62,0,9), '7-living':inn([36,14],[22,26],62,0,9), '8-primary':inn([76,12],[58,2],62,0,9)}};
