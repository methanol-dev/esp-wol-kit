# ESP-WOL-Kit DIY & Affiliate Hub (`web/`)

Trang hướng dẫn DIY mã nguồn mở, tải Tool miễn phí và danh sách linh kiện (BOM) Shopee Affiliate cho **ESP-WOL-Kit** (xây dựng bằng **Astro 5** tĩnh 100%, tự sinh `sitemap-index.xml`, JSON-LD `WebSite` / `SoftwareApplication` / `FAQPage` / `HowTo` / `Article`).

## Chạy thử trên máy

```powershell
cd web
npm install
npm run dev
```

Mở trình duyệt tại `http://localhost:4321`.

## Gắn link Shopee Affiliate

Chỉ cần sửa duy nhất object `AFFILIATE_URLS` trong `web/src/config/site.ts`:
- Thay 5 link tìm kiếm mặc định (`esp8266`, `usbDataCable`, `charger5v`, `tuyaPcie`, `smartPlug`) bằng link rút gọn Shopee Affiliate (`https://s.shopee.vn/...`) sau khi được duyệt.
- Mọi nút và link Shopee trên toàn bộ trang chủ, trang tải tool, footer và các bài hướng dẫn sẽ tự cập nhật theo (kèm sẵn `rel="sponsored noopener noreferrer"`).
- Sau khi sửa, chạy `npm run build` trong `web/` rồi deploy lại.

## Live URL

- Production: `https://wol.methanol.io.vn`

## Deploy miễn phí lên Cloudflare Pages

- **Framework preset**: `Astro`
- **Root directory**: `web`
- **Build command**: `npm run build`
- **Build output directory**: `dist`
- **Environment variable** (tùy chọn): `PUBLIC_SITE_URL=https://tenmien-cua-ban.vn`
