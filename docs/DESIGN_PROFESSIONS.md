# Kịch bản ba nghề và linh căn (Mô hình A — chốt 2026-11-30)

**Nghề quyết định bộ kỹ năng, vũ khí và động tác. Linh căn chỉ ấn hệ lên kỹ năng của nghề.** Đổi linh căn không tạo bộ kỹ năng mới.

## Nghề

| Nghề (mã) | Vũ khí | Kiểu sát thương | Lối chơi |
| --- | --- | --- | --- |
| Chiến Binh (`MELEE`) | Đao, kiếm, thương | Vật lý, theo Lực | Áp sát, quét vòng, đâm xuyên, khiên thân |
| Cung Thủ (`ARCHER`) | Cung, nỏ | Vật lý, theo Nhanh nhẹn, cần tầm nhìn | Bắn liên tiếp, xuyên giáp, mưa tên, tăng tốc |
| Pháp Sư (`MAGE`) | Gậy, trượng, sách | Pháp thuật, theo Năng lượng, cần tầm nhìn | Linh đạn, nổ vùng, kết giới, hồi linh lực |

Búa và chùy đã bỏ khỏi game: không bán, không rơi, không trang bị mới (catalog vẫn giữ cho Admin).

## Ô kỹ năng

- **Ô 1 — đòn cơ bản Ngũ Hành của nghề** (`NGU_HANH_MELEE/ARCHER/MAGE`): tự gán, không cần học. Chỉ tính tương khắc theo linh căn, không ấn hệ.
- **Ô 2–5 — chọn 4 trong 6 kỹ năng nghề**, mở dần theo cảnh giới (`tier` = số thứ tự cảnh giới tối thiểu để lĩnh hội).

| Nghề | Cảnh giới 1 | Cảnh giới 1 | Cảnh giới 2 | Cảnh giới 3 | Cảnh giới 4 | Cảnh giới 5 |
| --- | --- | --- | --- | --- | --- | --- |
| Chiến Binh | Liệt Nguyệt Trảm (quét vùng) | Bách Bộ Thương (đâm xa) | Thiết Hộ Thể (khiên 15%) | Phá Giáp Kích | Chiến Ý Bộc Phát (+25% công) | Vạn Kiếm Quy Tông (tuyệt kỹ vùng) |
| Cung Thủ | Liên Châu Tiễn | Xuyên Phong Tiễn (tầm 14) | Phá Giáp Tiễn | Phong Hành Bộ (+25% tốc) | Tán Hoa Tiễn (vùng) | Thiên Tiễn Vũ (tuyệt kỹ vùng) |
| Pháp Sư | Linh Quang Đạn | Linh Bạo (nổ vùng) | Kết Giới (khiên 20%) | Tụ Khí Hồi Nguyên (+30 MP) | Ngưng Linh Trận (vùng, làm chậm) | Thiên Địa Pháp Tướng (tuyệt kỹ vùng) |

Nhân vật mới được lĩnh hội và gán sẵn 2 kỹ năng cảnh giới 1.

## Linh căn = ấn hệ + nội tại

Mọi đòn trúng của kỹ năng nghề **có sát thương** được ấn hệ theo linh căn nhân vật. Kỹ năng hỗ trợ (khiên, buff) và đòn cơ bản ô 1 không ấn hệ.

| Linh căn | Ấn hệ |
| --- | --- |
| Kim | Phá giáp mục tiêu 2s |
| Mộc | Trói chân 1.2s |
| Thủy | Làm chậm 25% trong 2s |
| Hỏa | Thiêu đốt 4/giây trong 3s |
| Thổ | Choáng 0.7s |
| Quang | +15% sát thương |
| Ám | Nguyền rủa 15% trong 3s |
| Phong | +1 tầm, +5% sát thương |
| Lôi | +5% sát thương, choáng 0.55s |

- Nội tại linh căn (9 kỹ năng bị động) tự áp dụng theo linh căn, không phụ thuộc nghề, không cần học.
- Tương khắc ngũ hành vẫn tính theo linh căn người đánh và quái.
- Hình hiệu ứng: nghề/vũ khí chọn động tác, mã kỹ năng chọn hình. Kỹ năng gắn `vfxByRoot` (Xuyên Phong Tiễn, Ngưng Linh Trận, Thiên Địa Pháp Tướng) đổi hình theo linh căn; màu theo linh căn.

## Nhân vật cũ (chưa có nghề)

Khi vào game, nhân vật `profession = NULL` được mời chọn nghề một lần (`POST /api/player/profession`). BE ghi nghề, cấp 2 kỹ năng cảnh giới 1 và thay loadout. Vũ khí đang mặc không hợp nghề được cất vào túi; túi đầy thì không đổi gì và báo lỗi. Trước khi chọn, nhân vật giữ luật kỹ năng cũ.

## Nguồn dữ liệu

- Kỹ năng nghề: `tutien_pixel_be/src/data/profession-skills.js` (Admin xem và sửa được như kỹ năng seed; `linhCan: 'ANY'` chỉ dùng cho kỹ năng có nghề).
- Ấn hệ: `tutien_pixel_be/src/skills/root-imbue.js`.
- Vũ khí theo nghề: `PROFESSIONS` trong `profession-skills.js`.

## Nghiệm thu

Trên BE và MySQL thật:
- Tạo đủ ba nghề, đăng nhập lại.
- Thử trang bị sai nghề (bị từ chối) và mua búa/chùy (bị từ chối).
- Dùng kỹ năng nghề với nhiều linh căn: đúng ấn hệ trên mục tiêu.
- Nhân vật cũ chọn nghề: vũ khí sai nghề về túi, loadout mới đúng nghề.
