'use strict';
const $ = id => document.getElementById(id);
const root = location.pathname.replace(/\/shop\/?$/, '');
const money = n => '₹' + Number(n).toLocaleString('en-IN', {maximumFractionDigits:2});
const bag = new Map();
let page = 1, searchId = 0, quote, requestId, busy = false;
let source = new URLSearchParams(location.search).has('product') ? 'share' : 'web';
async function api(path, data) {
  const res = await fetch(root + path, {
    method: data ? 'POST' : 'GET', headers: { 'Content-Type':'application/json','X-KV-Shop':'1' },
    body: data ? JSON.stringify(data) : undefined, signal: AbortSignal.timeout(18000)
  });
  const json = await res.json();
  if (!res.ok) throw Error(json.message || 'Please try again.');
  return json;
}
const error = e => { $( $('panel').open ? 'error' : 'notice').textContent = e.message || 'Please try again.'; };
function node(tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}
function button(label, action, cls) {
  const b = node('button',label,cls);
  b.type = 'button';
  b.onclick = () => Promise.resolve().then(action).catch(error);
  return b;
}
const track = (productId, kind) => api('/shop/event',{productId,kind,source}).catch(()=>{});
const lines = () => [...bag.values()].map(i => ({productId:i.id,quantity:i.quantity,expectedPrice:i.price}));
function totals() {
  const entries = lines();
  $('cart').textContent = 'Bag · ' + entries.reduce((n,i)=>n+i.quantity,0);
  const full = entries.reduce((n,i)=>n+Math.round(i.expectedPrice*100)*i.quantity,0)/100;
  $('total').textContent = quote ? money(quote.quotedPaise/100)+' · Saved '+money(quote.savings) : money(full);
  $('checkout').hidden = !bag.size;
  $('checkout').style.display = bag.size ? 'block' : 'none';
}
function changed() { quote = undefined; requestId = undefined; totals(); }
function add(item, qty=1) {
  if (!item.price || !item.baseStock) throw Error('This craft is unavailable.');
  const old = bag.get(item.id)?.quantity || 0;
  if (old + qty > item.baseStock) throw Error('Maximum available quantity is '+item.baseStock);
  bag.set(item.id,{...item,quantity:old+qty});
  changed();
  track(item.id,'adds');
  $('notice').textContent = item.title+' added to bag.';
}
const viewed=new Set();
const visible = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (entry.intersectionRatio < 0.5) continue;
    const id=entry.target.dataset.id;
    if (!viewed.has(id)) { viewed.add(id); track(id,'views'); }
    visible.unobserve(entry.target);
  }
}, {threshold:0.5});
function card(item) {
  const a = node('article'), body = node('div'), photo = node('a');
  photo.href = root+'/showcase/craft/'+item.id;
  const url = item.thumbnailUrl || item.marketingUrl;
  if (url?.startsWith('https://')) {
    const img = node('img'); img.src=url; img.alt=item.title; img.loading='lazy'; photo.append(img);
  } else photo.append(node('span',item.category,'blank'));
  const name = node('a',item.title); name.href=photo.href;
  const heading=node('h3'); heading.append(name);
  body.append(node('small',[item.artisanName,item.artisanRegion].filter(Boolean).join(' · ')),heading);
  if (item.offer) body.append(node('strong',item.offer.code+' · '+item.offer.percent+'% off'));
  const line=node('div',null,'line');
  const available=item.price && item.baseStock;
  const buy=button(available?'Add to bag':'Unavailable',()=>add(item),'primary');
  buy.disabled=!available;
  line.append(node('strong',item.price?money(item.price):'—'),buy);
  body.append(line); a.append(photo,body); a.dataset.id=item.id; $('grid').append(a); visible.observe(a);
}
async function detail(id) {
  const p=await api('/marketplace/'+encodeURIComponent(id));
  return {...p, price:p.pricing.recommendedPrice, thumbnailUrl:p.media.thumbnail,artisanName:p.artisan.name};
}
async function browse(next=false) {
  const version=++searchId, q=$('query').value.trim();
  const target=next?page+1:1;
  $('more').disabled=true;
  $('notice').textContent='Loading crafts…';
  try {
    const data=await api(q?'/marketplace/search?limit=100&q='+encodeURIComponent(q):'/marketplace/feed?page='+target);
    if(version!==searchId)return;
    if(!next){visible.disconnect();$('grid').replaceChildren();}
    page=target;
    data.forEach(card);
    $('notice').textContent=$('grid').children.length?'':'No crafts found. Try another search.';
    $('more').hidden=!!q || data.length<20;
  } finally { if(version===searchId)$('more').disabled=false; }
}
function panel(title) {
  $('heading').textContent=title; $('rows').replaceChildren(); $('error').textContent='';
  $('checkout').style.display='none';
  if(!$('panel').open)$('panel').showModal();
}
function cart() {
  panel('Shopping bag');
  if (!bag.size) $('rows').append(node('p','Your bag is empty.'));
  for(const item of bag.values()){
    const row=node('div',null,'line'), n=node('input');
    n.type='number'; n.min='1'; n.max=item.baseStock; n.value=item.quantity;
    n.setAttribute('aria-label',item.title+' quantity');
    n.onchange=()=>{ if(n.value && n.checkValidity()){item.quantity=Number(n.value); changed();} else n.value=item.quantity; };
    row.append(node('span',item.title+' · '+money(item.price)),n,button('Remove',()=>{bag.delete(item.id);changed();cart();}));
    $('rows').append(row);
  }
  totals();
}
const session = api('/shop/session',{}).then(()=>true).catch(()=>false);
async function orders() {
  panel('My orders');
  if (!await session) throw Error('Enable cookies and reload to view orders.');
  const history=await api('/shop/orders');
  if (history.length) $('rows').append(button('Forget this device',async()=>{
    if(confirm('Remove order access from this browser? This cannot be undone.')){
      await api('/shop/forget',{});location.reload();
    }
  }));
  if (!history.length) $('rows').append(node('p','No orders in this browser.'));
  for(const o of history) {
    const row=node('div',null,'order');
    row.append(node('small',o.id),node('h3',money(o.totalAmount)+' · '+o.status),node('p',o.items.map(i=>i.quantity+' × '+i.title).join(', ')));
    if(o.shipment.trackingNumber)row.append(node('p',[o.shipment.carrier,o.shipment.trackingNumber,o.shipment.stage].join(' · ')));
    const act=async(action,data)=>{await api('/shop/orders/'+o.id+'/'+action,data||{});await orders();};
    if(['PENDING','CONFIRMED'].includes(o.status))row.append(button('Cancel order',()=>confirm('Cancel this order?')&&act('cancel')));
    if(o.status==='SHIPPED' && o.shipment.stage!=='RETURNED')row.append(button('Confirm delivery',()=>confirm('Have you received all items?')&&act('received')));
    if(o.returnState)row.append(node('p','Return · '+o.returnState));
    else if(o.status==='DELIVERED')row.append(button('Request return',()=>{
      const body=prompt('Describe the issue and include a contact method for support.'); if(body)return act('return',{body});
    }));
    row.append(button('Buy again',async()=>{
      const items=await Promise.all(o.items.map(i=>detail(i.productId)));
      if(items.some((i,n)=>!i.price||!i.baseStock||i.baseStock<o.items[n].quantity+(bag.get(i.id)?.quantity||0)))throw Error('Some items are unavailable at the requested quantity.');
      source='repeat';items.forEach((i,n)=>add(i,o.items[n].quantity));cart();
    }));
    $('rows').append(row);
  }
}
$('close').onclick=()=>{if(!busy)$('panel').close();};
$('cart').onclick=cart;
$('orders').onclick=()=>orders().catch(error);
$('search').onsubmit=e=>{e.preventDefault();browse().catch(error);};
$('more').onclick=()=>browse(true).catch(error);
$('code').oninput=changed;
$('apply').onclick=async()=>{
  const coupon=$('code').value.trim().toUpperCase(), items=lines();
  try {
    const value=await api('/shop/quote',{coupon,items});
    if(coupon===$('code').value.trim().toUpperCase() && JSON.stringify(items)===JSON.stringify(lines())){
      quote={coupon,...value}; requestId=undefined; totals(); $('error').textContent='';
    }
  } catch(e){changed();error(e);}
};
$('checkout').onsubmit=async e=>{
  e.preventDefault();
  if(busy)return;
  busy=true;$('panel').inert=true;
  try {
    if(!await session)throw Error('Enable cookies and reload before ordering.');
    if($('code').value.trim()&&!quote)throw Error('Apply the coupon or clear it before ordering.');
    requestId ||= crypto.randomUUID();
    const data=await api('/shop/checkout',{items:lines(),shippingAddress:$('address').value.trim(),buyerPhone:$('phone').value,
      paymentMethod:'COD',source,requestId,coupon:quote?.coupon,quotedPaise:quote?.quotedPaise});
    bag.clear(); changed(); $('checkout').reset(); $('panel').close();
    $('notice').textContent='Order confirmed · '+money(data.totalAmount)+' · '+data.orderIds.join(', ');
  } catch(e){error(e);} finally {busy=false;$('panel').inert=false;}
};
$('panel').oncancel=e=>{if(busy)e.preventDefault();};
const Speech=window.SpeechRecognition || window.webkitSpeechRecognition;
$('voice').onclick=()=>{
  if(!Speech){$('notice').textContent='Use keyboard dictation or type a search in this browser.';$('query').focus();return;}
  const speech=new Speech();speech.lang=$('language').value;
  speech.onresult=e=>{
    const command=e.results[0][0].transcript.trim();
    if (/^(show (my )?(cart|bag)|कार्ट दिखाओ|కార్ట్ చూపించు)$/i.test(command)) return cart();
    if (/^(show (my )?orders|ऑर्डर दिखाओ|ఆర్డర్లు చూపించు)$/i.test(command)) return orders().catch(error);
    $('query').value=command.replace(/^(search for|find|show me) /i,'');
    browse().then(()=>{
      const count=$('grid').children.length;
      const response={'hi-IN':count+' उत्पाद मिले','te-IN':count+' వస్తువులు దొరికాయి','en-IN':count+' results'};
      if(window.speechSynthesis) {
        const voice=new SpeechSynthesisUtterance(response[speech.lang]);
        voice.lang=speech.lang;window.speechSynthesis.speak(voice);
      }
    }).catch(error);
  };
  speech.onerror=()=>{$('notice').textContent='Voice unavailable. Please type your search.';};
  speech.onstart=()=>{$('notice').textContent='Listening…';};
  speech.start();
};
const product=new URLSearchParams(location.search).get('product');
if(product)detail(product).then(card).catch(error);
else browse().catch(error);
