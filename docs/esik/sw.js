const rev='885e208beb21c2cb', files=["index.html", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png"]
'use strict'
const scope=self.registration.scope
const prefix='esik-web:'+scope+':'
const current=prefix+rev
const paths=files.map(file=>new URL(file,scope).href)
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(current)
 await cache.addAll(paths.map(url=>new Request(url,{cache:'reload'})))
 await self.skipWaiting()
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==current)await caches.delete(key)
 await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return
 const url=new URL(event.request.url)
 url.search='';url.hash=''
 const target=url.href===scope?paths[0]:url.href
 if(!paths.includes(target))return
 event.respondWith((async()=>{
  const cache=await caches.open(current)
  const saved=await cache.match(target)
  if(event.request.mode==='navigate'){
   try{
    const fresh=await fetch(event.request,{cache:'no-cache'})
    if(fresh.ok)return fresh
    if(!saved)return fresh
   }catch(error){if(!saved)throw error}
  }
  return saved||fetch(event.request)
 })())
})
