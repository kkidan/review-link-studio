const express=require('express');
const path=require('path');
const fs=require('fs');
const crypto=require('crypto');
const QRCode=require('qrcode');
require('dotenv').config();
const app=express();
const port=process.env.PORT||3000;
const historyPath=path.join(__dirname,'data','history.json');
app.use(express.json({limit:'2mb'}));
app.use(express.static(path.join(__dirname,'public')));
const readHistory=()=>{try{return JSON.parse(fs.readFileSync(historyPath,'utf8'))}catch{return[]}};
const writeHistory=(x)=>fs.writeFileSync(historyPath,JSON.stringify(x,null,2));
app.post('/api/search',async(req,res)=>{
 try{
  const query=String(req.body.query||'').trim();
  if(query.length<2)return res.status(400).json({error:'Enter a business name and city.'});
  if(!process.env.GOOGLE_MAPS_API_KEY)return res.status(500).json({error:'Missing GOOGLE_MAPS_API_KEY in .env.'});
  const r=await fetch('https://places.googleapis.com/v1/places:searchText',{method:'POST',headers:{'Content-Type':'application/json','X-Goog-Api-Key':process.env.GOOGLE_MAPS_API_KEY,'X-Goog-FieldMask':'places.id,places.displayName,places.formattedAddress,places.rating,places.userRatingCount,places.googleMapsUri'},body:JSON.stringify({textQuery:query,maxResultCount:8,languageCode:'en'})});
  const text=await r.text(); let data={}; try{data=text?JSON.parse(text):{}}catch{return res.status(502).json({error:'Google returned an unreadable response.'})}
  if(!r.ok)return res.status(r.status).json({error:data?.error?.message||'Google Places search failed.'});
  const places=(data.places||[]).filter(p=>p.id).map(p=>({placeId:p.id,name:p.displayName?.text||'Unnamed business',address:p.formattedAddress||'Address unavailable',rating:Number.isFinite(p.rating)?p.rating:null,reviewCount:Number.isFinite(p.userRatingCount)?p.userRatingCount:null,mapsUrl:p.googleMapsUri||'',reviewUrl:`https://search.google.com/local/writereview?placeid=${encodeURIComponent(p.id)}`}));
  res.json({places});
 }catch(e){console.error(e);res.status(500).json({error:'Something went wrong.'})}
});
app.post('/api/qr',async(req,res)=>{try{const url=String(req.body.url||'');if(!url.startsWith('https://search.google.com/local/writereview?placeid='))return res.status(400).json({error:'Invalid review link.'});res.json({dataUrl:await QRCode.toDataURL(url,{width:1000,margin:2,errorCorrectionLevel:'H'})})}catch(e){res.status(500).json({error:'Could not generate QR code.'})}});
app.get('/api/history',(req,res)=>res.json({items:readHistory().sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt))}));
app.post('/api/history',(req,res)=>{const items=readHistory();const item={id:crypto.randomUUID(),placeId:req.body.placeId,name:req.body.name,address:req.body.address,rating:req.body.rating,reviewCount:req.body.reviewCount,reviewUrl:req.body.reviewUrl,createdAt:new Date().toISOString()};const old=items.find(x=>x.placeId===item.placeId);if(old){Object.assign(old,item,{id:old.id});writeHistory(items);return res.json({updated:true,item:old})}items.push(item);writeHistory(items);res.status(201).json({updated:false,item})});
app.delete('/api/history/:id',(req,res)=>{const items=readHistory();writeHistory(items.filter(x=>x.id!==req.params.id));res.status(204).end()});
app.listen(port,()=>console.log(`Review Link Studio running at http://localhost:${port}`));
