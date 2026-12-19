# ESP-WOL-Kit SEO Storefront (`web/`)

Trang bán hàng & tài liệu kỹ thuật tối ưu SEO cho **ESP-WOL-Kit** (xây dựng bằng **Astro 5** tĩnh 100%, tự sinh `sitemap-index.xml`, JSON-LD `Product` / `FAQPage` / `HowTo` / `SoftwareApplication`).

## Chạy thử trên máy

```powershell
cd web
npm install
npm run dev
```

Mở trình duyệt tại `http://localhost:4321`.

## Đổi thông tin bán hàng (Zalo / Shopee / Domain)

Chỉ cần sửa đúng 2 file:
1. `web/src/config/site.ts` — cập nhật `CONTACT.zaloPhone`, `CONTACT.zaloUrl`, `CONTACT.shopeeUrl`, `PACKAGES` (giá bán & nội dung từng gói).
2. `web/public/robots.txt` — đổi `espwol.vn` thành domain thật của bạn.

## Live URL

- Production: `https://wol.methanol.io.vn`

## Deploy miễn phí lên Cloudflare Pages

- **Framework preset**: `Astro`
- **Root directory**: `web`
- **Build command**: `npm run build`
- **Build output directory**: `dist`
- **Environment variable** (tùy chọn): `PUBLIC_SITE_URL=https://tenmien-cua-ban.vn`
