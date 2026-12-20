# Giám sát trạng thái tài xế (bản thử nghiệm 0.1)

Ứng dụng web chạy hoàn toàn trong trình duyệt: nhận video (webcam hoặc tệp video), dùng MediaPipe Face Landmarker
(478 điểm mốc khuôn mặt + blendshapes + ma trận tư thế đầu) để phát hiện:

| Trạng thái | Cách phát hiện (mặc định, độ nhạy "vừa") |
|---|---|
| NGỦ GẬT (báo động liên tục) | Mắt nhắm liên tục ≥ 1,5 s, hoặc đầu gục > 1 s kèm mắt nhắm |
| Buồn ngủ | PERCLOS 60 s ≥ 15% (sau ≥ 20 s dữ liệu), hoặc ≥ 3 lần ngáp / ≥ 2 lần gật đầu trong 5 phút |
| Mất tập trung | Quay đầu ngang > 30° hoặc cúi > 25° so với lúc hiệu chuẩn, kéo dài > 2,5 s |
| Nghi suy giảm / say (thử nghiệm) | Điểm 0–100 từ mí mắt sụp, tỷ lệ chớp mắt dài (> 300 ms), độ lắc lư đầu 20 s. ≥ 60 thì cảnh báo |
| NGỦ GẬT do gục đầu (khi mất mặt) | Mô hình tư thế (Pose Landmarker lite) đo khoảng cách đầu–vai so với lúc hiệu chuẩn: tụt dưới 70% trong 0,7 s; hoặc đầu đang cúi dần / mắt nhắm trong 1,5 s trước khi mất mặt và đầu thấp hơn bình thường |
| Mất tập trung (không thấy mặt) | Vẫn thấy đầu–vai ở vị trí bình thường nhưng không thấy mặt > 3 s |
| Không thấy tài xế | Không thấy cả mặt lẫn vai > 3 s |

Độ mở mắt dùng Eye Aspect Ratio (EAR) so với giá trị chuẩn lấy trong ~60 khung hình đầu (hiệu chuẩn).
Cảnh báo: khung video nhấp nháy đỏ, chuông (Web Audio), giọng nói tiếng Việt (speechSynthesis), nhật ký sự kiện.

## Dùng trên điện thoại / tablet đặt trên xe

1. Mở trang qua HTTPS (trình duyệt chỉ cho dùng camera trên HTTPS hoặc localhost).
2. Bấm "Bật camera" (camera trước), cho phép quyền camera, rồi "Chế độ lái xe": toàn màn hình, chữ lớn, giữ màn hình luôn sáng (Wake Lock).
3. Bấm "Tải và cài ứng dụng" ở đầu trang. Android/Chrome/Edge hiện hộp cài đặt; iPhone/iPad hiện hướng dẫn Safari → Chia sẻ → Thêm vào MH chính. Dòng "✓ Đã tải xong" nghĩa là toàn bộ mô hình đã lưu trong máy và ứng dụng chạy được khi mất sóng.
4. Đặt máy trên giá trước mặt, ngang tầm mắt, cắm sạc. Ứng dụng phải luôn mở ở màn hình chính: trình duyệt di động tắt camera khi ứng dụng bị ẩn (nhật ký sẽ ghi lại).

## Chạy cục bộ (dùng được webcam)

Dự án dùng [Vite](https://vite.dev) (cần Node.js 20.19 trở lên):

```bash
npm install
npm run dev       # máy chủ phát triển: http://localhost:5173 (tải lại nóng, không đăng ký service worker)
npm run build     # đóng gói vào dist/ (băm tên tệp, ghi danh sách precache vào dist/sw.js)
npm run preview   # chạy thử bản dist/ tại http://localhost:4173 (có service worker, dùng để thử offline)
```

Camera chỉ hoạt động trên `localhost` hoặc HTTPS. Mọi thư viện và mô hình đã được đóng gói sẵn trong
`src/vendor/`, `public/vendor/` và `public/models/`, không cần Internet khi chạy. Triển khai: đưa thư mục `dist/` lên Netlify.

## Thành phần

- `index.html` – trang giám sát (điểm vào của Vite); `settings.html` – trang cài đặt
- `src/main.js` – logic phân tích; `src/style.css` – giao diện dùng chung
- `src/settings.js` – cài đặt lưu trong localStorage (khoá `dms-settings`); `src/settings-page.js` – trang cài đặt
- `src/audio.js` – âm thanh cảnh báo, rung, giọng nói
- `src/vendor/vision_bundle.mjs` – @mediapipe/tasks-vision 1.2.3 (Apache-2.0), được Vite đóng gói vào bản build
- `public/vendor/wasm/` – tệp WASM của MediaPipe, nạp lúc chạy theo đường dẫn
- `public/models/pose_landmarker_lite.js` – mô hình Pose Landmarker lite (Apache-2.0), dùng để theo dõi đầu và vai khi mất mặt
- `public/models/face_landmarker.js` – mô hình Face Landmarker float16 của Google (Apache-2.0), mã hoá base64
- `public/` – các tệp được chép nguyên vào `dist/`: biểu tượng, ảnh chụp màn hình, `manifest.webmanifest`, `sw.js`, `_headers`
- `vite.config.js` – cấu hình Vite, kèm plugin ghi `VERSION` và danh sách precache vào `sw.js` khi build

## Giới hạn

- Không thể xác định nồng độ cồn từ video; chỉ số "say" là suy đoán.
- Ban đêm cần camera hồng ngoại (IR); kính râm che mắt làm mất tín hiệu PERCLOS.
- Ngưỡng là giá trị khởi điểm từ tài liệu (PERCLOS P80, EAR), chưa được hiệu chỉnh trên dữ liệu thật của bạn.
- Hướng "cúi đầu" lấy từ ma trận tư thế của MediaPipe; cần thử với camera thật để xác nhận dấu.

## PWA (cài như ứng dụng, kiểu Squoosh)

- `manifest.webmanifest`: `display: standalone`, icon 48–512 px + icon maskable, 2 ảnh chụp màn hình (rộng/hẹp) để Chrome hiện hộp cài đặt có hình xem trước.
- `sw.js`: lưu trước toàn bộ ứng dụng và mô hình (~30 MB) để chạy hoàn toàn khi mất mạng. Lần đầu mở sẽ báo "Ứng dụng đã sẵn sàng dùng khi không có mạng".
- Khi có phiên bản mới, ứng dụng hiện thông báo "Đã có phiên bản mới" với nút **Cập nhật**. Nếu đang giám sát, cập nhật được hoãn đến khi bấm Dừng.
- Nút **Cài ứng dụng** chỉ hiện khi trình duyệt cho phép cài (Chrome/Edge trên Android và máy tính, trên máy tính còn có biểu tượng cài ở thanh địa chỉ) hoặc trên iPhone/iPad (hiện hướng dẫn Thêm vào MH chính).
- Phát hành bản mới: sửa mã, **tăng `version` trong `package.json`**, chạy `npm run build`, rồi đưa thư mục `dist/` lên Netlify. Tệp `_headers` báo cho Netlify không lưu đệm `sw.js` và `index.html`.
