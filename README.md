# PuzzleRadar — Mobile Puzzle Market Intelligence

**PuzzleRadar** là công cụ theo dõi thị trường game mobile giải đố (Puzzle / Board / Word) hoàn toàn miễn phí, tự động thu thập dữ liệu công khai từ **Apple App Store** và **Google Play** mỗi ngày và hiển thị qua Web Dashboard trực quan phục vụ nghiên cứu thị trường & đối thủ cho studio.

---

## 3 Tính năng chính

1. **Market Pulse (Tổng quan thị trường)**
   - Tổng hợp KPI từ snapshot mới nhất (1,200+ chart entries trên 5 thị trường **US · UK · JP · KR · VN**).
   - **Cross-Market Leaders:** Tự động phát hiện các tựa game đang dẫn đầu đồng thời trên nhiều quốc gia nhất.
   - **Top Grossing Puzzle (US / JP / KR):** Bảng rút gọn Top 10 game có thứ hạng doanh thu cao nhất tại 3 thị trường lớn.
   - **Recent Watchlist Updates:** Theo dõi nhanh lịch phát hành bản cập nhật mới nhất của các đối thủ sát ngách.

2. **Top Charts (Bảng xếp hạng chi tiết)**
   - Lọc linh hoạt theo **Store** (App Store / Google Play), **Chart** (Top Free / Top Grossing / Top Notable), **Thể loại** (Puzzle / Board / Word), **Quốc gia** (US / UK / JP / KR / VN), tìm kiếm theo tên game / publisher và lọc nhanh **Movers (`+Δ` / `NEW`)**.
   - Bấm vào bất kỳ game nào để mở **Game Detail Drawer** xem Release Notes, dải giá IAP, Screenshots cuộn ngang và 4 nút mở nhanh: **App Store**, **Google Play**, **Meta Ad Library**, **Google Ads Transparency**.

3. **Competitor Watchlist & Pain-Point Explorer**
   - So sánh trực quan **iOS vs Android** (Version, Rating, Rating Count, dải giá IAP, ngày cập nhật, Release Notes) cho 10 game đối thủ sát ngách.
   - **Pain-Point Explorer:** Tổng hợp 100 review 1–2★ mới nhất của đối thủ kèm bộ lọc từng game, tìm kiếm tự do và nút lọc nhanh từ khóa nỗi đau (`#ads`, `#pay`, `#hint`, `#bug`, `#freeze`, `#hard`, `#level`).

---

## Cách thêm / bớt game đối thủ trong Watchlist

Chỉnh sửa file [`scraper/watchlist.json`](scraper/watchlist.json). Mỗi game gồm các trường sau:

```json
{
  "slug": "ten-rut-gon",
  "name": "Tên hiển thị của game",
  "niche": "Phân nhóm ngách (VD: Hashi / Bridges)",
  "relevance": "Mức độ liên quan (VD: Direct competitor)",
  "iosId": "567583852",
  "androidId": "com.conceptispuzzles.hashi",
  "notes": "Ghi chú ngắn về điểm mạnh/chiến lược của đối thủ"
}
```

- **`iosId`**: Chuỗi số sau `/id` trong link Apple App Store (VD: `.../id567583852`).
- **`androidId`**: Tham số `id=` trong link Google Play (VD: `...?id=com.conceptispuzzles.hashi`).
- Sau khi chỉnh sửa và push lên `main` (hoặc chạy tay workflow với `run_scraper: true`), dữ liệu đối thủ mới cùng 10 review 1–2★ mới nhất sẽ tự động cập nhật.

---

## Lịch cập nhật tự động & Chạy local

- **Tự động hàng ngày (GitHub Actions):** Workflow [`.github/workflows/update-and-deploy.yml`](.github/workflows/update-and-deploy.yml) tự động chạy vào **07:00 sáng giờ Việt Nam (`00:00 UTC`)** mỗi ngày: kéo dữ liệu mới → commit vào `public/data/` → build & deploy thẳng lên **GitHub Pages**. Có thể bấm chạy tay bất cứ lúc nào qua tab **Actions → Run workflow**.
- **Chạy local:**
  ```bash
  # Chạy dashboard xem thử trên trình duyệt
  npm install
  npm run dev

  # (Tùy chọn) Kéo lại dữ liệu mới nhất thủ công
  pip install -r scraper/requirements.txt
  python scraper/fetch_market.py
  ```

---

## Ghi chú minh bạch về nguồn dữ liệu

- **Nguồn dữ liệu thật 100% công khai:**
  - **Apple App Store:** Official iTunes RSS Feeds (`Top Free` & `Top Grossing`, Top 30 mỗi thể loại) + iTunes Lookup API.
  - **Google Play:** Dữ liệu cửa hàng công khai qua `google-play-scraper` (kết quả tìm kiếm nổi bật theo ngách, chi tiết app, dải giá IAP và review 1–2★ mới nhất).
- **Giới hạn so với công cụ trả phí (AppMagic / Sensor Tower):**
  - Không hiển thị ước tính doanh thu tiền mặt hay lượt tải hàng ngày theo mô hình SDK kín; chỉ dùng dữ liệu xếp hạng, lượt rating, mốc cài đặt và dải giá IAP công khai.
  - Google Play không còn endpoint Top Grossing công khai nên danh sách Google Play phản ánh mức độ nổi bật theo từng thể loại và quốc gia.
  - Biến động hạng (`rankDelta`) và biến động rating (`ratingDelta`) bắt đầu hiển thị từ ngày chạy snapshot thứ 2 trở đi.
