import { indiaDay } from '../orders/commerce';
import { Controller, Get, Header, NotFoundException, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

const escape = (text: string | null | undefined) => (text ?? '').replace(/&/g, '&amp;')
  .replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const policy = "default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'";
const select = {
  id: true, artisanId: true, availableStock: true, baseStock: true, category: true,
  translations: { select: { title: true, shortDescription: true }, take: 1 },
  pricing: { select: { aiRecommendedPrice: true } },
  media: { where: { mediaType: 'ORIGINAL_PHOTO' }, orderBy: { displayOrder: 'asc' },
    select: { url: true }, take: 1 },
} as const;

function page(title: string, body: string, image?: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} · Kala Vaani</title><meta property="og:title" content="${escape(title)}">
${image?.startsWith('https://') ? '<meta property="og:image" content="' + escape(image) + '">' : ''}
<style>
*{box-sizing:border-box}body{background:#faf6f0;color:#30251f;font:17px/1.55 system-ui;margin:auto;max-width:1050px;padding:24px;overflow-wrap:anywhere}
header{color:#994224;letter-spacing:.2em;font-weight:750;border-bottom:1px solid #dbcaba;padding-bottom:14px}
h1,h2{font:600 clamp(2rem,5vw,3.6rem)/1.12 Georgia,serif;margin:22px 0 10px}
h2{font-size:1.4rem;margin-top:8px}a{color:#843a21}section{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(245px,100%),1fr));gap:20px;margin:28px 0}
article,section a{background:white;padding:18px;border-radius:16px;text-decoration:none;box-shadow:0 2px 10px #59371511}
article{max-width:700px;margin:25px auto}img{width:100%;max-height:60vh;object-fit:contain;border-radius:10px}section img{aspect-ratio:1;object-fit:cover}
strong{color:#24644b}small{display:block;color:#745947}a.button{display:inline-block;padding:12px 18px;background:#853b25;color:white;border-radius:10px;text-decoration:none;margin:14px 0}
</style></head><body><header><a href="../../shop">KALA VAANI</a></header><main>${body}</main></body></html>`;
}

function photo(url?: string) {
  return url?.startsWith('https://') ? '<img loading="lazy" alt="" src="' + escape(url) + '">' : '';
}
function price(item: { pricing: { aiRecommendedPrice: unknown } | null; availableStock: number; baseStock: number }) {
  const value = Number(item.pricing?.aiRecommendedPrice);
  return value > 0 ? '<strong>₹' + value.toLocaleString('en-IN') + '</strong> · ' +
    (Math.min(item.baseStock, item.availableStock) > 0 ? 'In stock' : 'Sold out') : 'Price unavailable';
}

@Controller('showcase')
export class ShowcaseController {
  constructor(private readonly db: PrismaService) {}

  @Get('shop/:id')
  @Header('Content-Security-Policy', policy)
  @Header('Content-Type', 'text/html; charset=utf-8')
  async shop(@Param('id', ParseUUIDPipe) id: string, @Query('page') value = '1') {
    const index = /^[1-9]\d{0,4}$/.test(value) ? Number(value) : 1;
    const seller = await this.db.user.findFirst({
      where: { id, isActive: true },
      select: {
        profile: { select: { fullName: true, businessName: true, region: true, craftType: true, bio: true } },
        sellerReviews: { where: { status: 'APPROVED' }, select: { fullName: true, businessName: true } },
        products: { where: { status: 'PUBLISHED' }, select, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 25, skip: (index - 1) * 24 },
      },
    });
    if (!seller?.products.length) throw new NotFoundException('Store unavailable');
    const p = seller.profile;
    const verified = p && seller.sellerReviews.some(r => r.fullName === p.fullName && r.businessName === p.businessName);
    const title = p?.businessName || p?.fullName || 'Artisan collection';
    const cards = seller.products.slice(0, 24).map(item => `<a href="../craft/${item.id}">
      ${photo(item.media[0]?.url)}<small>${escape(item.category)}</small>
      <h2>${escape(item.translations[0]?.title || item.category)}</h2>${price(item)}</a>`).join('');
    return page(title, `<h1>${escape(title)}</h1>${verified ? '<strong>Verified artisan</strong>' : ''}
      <small>${escape([p?.craftType,p?.region].filter(Boolean).join(' · '))}</small>
      <p>${escape(p?.bio)}</p><section>${cards}</section>
      ${index > 1 ? '<a href="?page=' + (index-1) + '">Previous</a> ' : ''}
      ${seller.products.length > 24 ? '<a href="?page=' + (index+1) + '">Next crafts</a>' : ''}`, seller.products[0]?.media[0]?.url);
  }

  @Get('certificate/:id')
  @Header('Content-Security-Policy', policy)
  @Header('Content-Type', 'text/html; charset=utf-8')
  async certificate(@Param('id', ParseUUIDPipe) id: string) {
    const product = await this.db.product.findFirst({
      where: { id, status: 'PUBLISHED', artisan: { isActive: true } },
      select: { category: true, artisanId: true, translations: select.translations,
        artisan: { select: { profile: { select: { fullName: true, businessName: true } },
          sellerReviews: { where: { status: 'APPROVED' }, select: { fullName: true, businessName: true } } } } },
    });
    const profile = product?.artisan.profile;
    if (!product || !profile || !product.artisan.sellerReviews.some(r =>
      r.fullName === profile.fullName && r.businessName === profile.businessName)) {
      throw new NotFoundException('No current verification for this craft');
    }
    const title = product.translations[0]?.title || product.category;
    const api = (process.env.PUBLIC_API_URL || 'http://localhost:3000/api/v1').replace(/\/+$/, '');
    const qr: { toDataURL: (url: string) => Promise<string> } = require('qrcode');
    const image = await qr.toDataURL(api + '/showcase/certificate/' + id);
    return page(title, `<article><small>ARTISAN VERIFICATION · KALA VAANI</small><h1>${escape(title)}</h1>
      <strong>Verified seller · ${escape(profile.businessName || profile.fullName)}</strong>
      <p>This listing belongs to a currently approved artisan. The QR checks the seller’s current status.
      It does not certify individual objects or materials.</p>
      <img alt="Scan to verify this listing" style="max-width:220px" src="${image}">
      <small>${id}</small><a href="../craft/${id}">View craft</a></article>`);
  }

  @Get('craft/:id')
  @Header('Content-Security-Policy', policy)
  @Header('Content-Type', 'text/html; charset=utf-8')
  async craft(@Param('id', ParseUUIDPipe) id: string) {
    const item = await this.db.product.findFirst({
      where: { id, status: 'PUBLISHED', artisan: { isActive: true } },
      select: { ...select, artisan: { select: { profile: { select: { businessName: true, fullName: true } }, sellerReviews: { where: { status: 'APPROVED' }, select: { fullName: true, businessName: true } } } } },
    });
    if (!item) throw new NotFoundException('Craft unavailable');
    await this.db.trafficDay.upsert({
      where: { day_artisanId_source: { day: indiaDay(), artisanId: item.artisanId, source: 'share' } },
      create: { day: indiaDay(), artisanId: item.artisanId, source: 'share', views: 1 },
      update: { views: { increment: 1 } },
    }).catch(() => {});
    const copy = item.translations[0];
    const title = copy?.title || item.category;
    const maker = item.artisan.profile;
    const verified = maker && item.artisan.sellerReviews.some(r => r.fullName === maker.fullName && r.businessName === maker.businessName);
    return page(title, `<article>${photo(item.media[0]?.url)}<h1>${escape(title)}</h1>
      <a href="../shop/${item.artisanId}">${escape(maker?.businessName || maker?.fullName || 'View artisan store')}</a>
      <p>${escape(copy?.shortDescription)}</p>${price(item)}<br>
      <a class="button" href="artisan://buyer/product/${id}">Open in Kala Vaani</a>
      <a class="button" href="../../shop?product=${id}">Shop on the web</a>
      ${verified ? '<p><a href="../certificate/' + id + '">Verify artisan · QR certificate</a></p>' : ''}</article>`, item.media[0]?.url);
  }
}
