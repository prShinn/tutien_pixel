# Cân bằng vai trò — Thiết kế đợt 1

Trạng thái: **chờ duyệt**, chưa viết code. Khảo sát ngày 2026-12-03.

## 0. Đã chốt
- 3 nghề, mỗi nghề 2 nhánh. Kiếm Khách (kiếm): Hộ Kiếm / Sát Kiếm. Cung Thủ (cung): Thần Tiễn / Phong Tiễn. Pháp Sư (trượng): Thiên Pháp / Linh Pháp.
- Nhánh phụ trợ (Hộ Kiếm, Linh Pháp) vẫn tự cày được, đạt khoảng **80%** tốc độ của nhánh cày nhanh nhất.
- Hệ số thưởng theo vai trò phải chỉnh được mà không sửa code.
- Giữ ý đồ gốc: giết quái không cho tu vi.

## 1. Hiện trạng trong code (BE)
| Chủ đề | Hiện trạng |
|---|---|
| Nguồn tu vi | Nhiệm vụ, thư, điểm danh, hấp thụ vật phẩm, đột phá. Không có từ giết quái. |
| Tổ đội | Không tìm thấy hệ thống party trong `src/`. |
| Sát thương PK | Dùng chung `damageFor`, **không có hệ số giảm riêng cho PK**. |
| Khống chế trong PK | Đường đánh người chơi **không áp hiệu ứng của kỹ năng lên đối thủ**. |
| Debuff trên người chơi | Chỉ do quái gây (`applyPlayerDebuff`). Thấy `slow` làm chậm di chuyển; chưa thấy `stun`/`root` chặn thao tác. |
| Nội dung chỉnh được | Bảng `admin_content_records` (có version, người sửa); danh sách cho sửa ở `admin-content-service.js` (`EDITABLE`). |

## 2. Phạm vi đợt 1
1. **1A. Cấu hình vai trò** (nền cho các đợt sau).
2. **1B. Hệ số PK**: giảm sát thương và hồi máu giữa người với người.
3. **1C. Hệ số thưởng theo vai trò**: tu vi, xu, tỉ lệ rơi đồ.
4. **1D. Khống chế trong PK + giảm dần**: việc mới hoàn toàn (hiện chưa có khống chế trong PK), nên làm sau cùng và nghiệm thu riêng.

Ngoài phạm vi: chọn nhánh, chia lại kỹ năng, buff đồng đội, khiêu khích, tổ đội.

## 3. Lưu cấu hình ở đâu
**Chọn: mặc định trong code + ghi đè trong `admin_content_records`** (`collection_name = 'roleBalance'`).

| Phương án | Ưu | Nhược |
|---|---|---|
| File config thuần | Đơn giản | Đổi số phải deploy |
| Bảng mới | Cột rõ ràng | Thêm migration, phải tự làm version và audit |
| **`admin_content_records`** | Không migration, có version và người sửa, dùng lại API admin | Dữ liệu là JSON, phải validate chặt |

- Mặc định: `src/data/role-balance.js`. DB hỏng hoặc bản ghi sai thì dùng mặc định và ghi log.
- Khóa tra theo thứ tự: nhánh → nghề → `default`. Đợt 1 chưa có nhánh nên tra theo nghề; đợt 3 chỉ thêm bản ghi.

```json
{
  "id": "MAGE_SUPPORT",
  "reward": { "tuVi": 1.0, "xu": 1.0, "dropRate": 1.0 },
  "combat": { "pveDamage": 1.0, "pvpDamageDealt": 1.0, "pvpDamageTaken": 1.0, "pvpHeal": 1.0 }
}
```
Bản ghi `default`: thêm `pvp: { "damage": 0.45, "heal": 0.6, "ccWindowMs": 10000, "ccSteps": [1, 0.5, 0] }`.

Giới hạn khi lưu: hệ số thưởng 0.5–1.5; hệ số chiến đấu 0.25–2.0; từ chối khóa lạ, `NaN`, số âm.

## 4. Quy tắc áp dụng
### Thưởng
| Nguồn | Áp hệ số | Lý do |
|---|---|---|
| Tu vi và xu từ nhiệm vụ | Có | Gắn với công sức chơi |
| Tu vi từ hấp thụ vật phẩm | Có | Đường tu luyện chính |
| Tỉ lệ rơi đồ khi giết quái | Có | Bù cho nhánh cày chậm nếu cần |
| Thư, điểm danh | Không | Quà cố định, phải đúng số đã công bố |
| Giết quái → tu vi | Không có | Giữ ý đồ gốc |

- **Mặc định mọi hệ số = 1.0.** Nhánh phụ trợ đã cày chậm hơn 20%; giảm thêm thưởng là phạt hai lần. Muốn bù thì nâng `dropRate` hoặc `tuVi` lên 1.05–1.15.
- Tính trong transaction hiện có, theo `profession` đọc từ DB, không nhận từ client.
- Số thực nhận ghi vào kết quả mutation, nên gửi lại cùng `requestId` không tính lại theo cấu hình mới.
- Làm tròn xuống, tối thiểu 1 nếu phần thưởng gốc > 0.

### PK
- `damage = damageFor(...) × pvp.damage × người đánh.pvpDamageDealt × người bị.pvpDamageTaken`, tối thiểu 1 nếu không né.
- Hồi máu bản thân khi đánh người chơi nhân `pvp.heal × pvpHeal`.
- Số 0.45 là điểm khởi đầu; mục tiêu một trận đấu tay đôi 8–15 giây.

### Khống chế (1D)
- Chỉ áp `slow`, `root`, `stun` từ kỹ năng trúng người chơi.
- BE phải chặn thật: `root` chặn di chuyển; `stun` chặn di chuyển, đánh, dùng kỹ năng. FE chỉ hiển thị.
- Trong `ccWindowMs`: lần 1 đủ thời gian, lần 2 một nửa, lần 3 miễn nhiễm. Tính chung cho ba loại.
- Trạng thái giữ trong phiên realtime; chết hoặc đổi bản đồ thì xóa.

## 5. Mục tiêu 80%
Đợt 1 **chưa tạo ra** chênh lệch này vì chưa có nhánh. Chuẩn bị sẵn script `scripts/simulate-balance.js` (chỉ đọc catalog, không đụng DB):
- Thời gian giết quái chuẩn theo cấp, cộng thời gian nghỉ hồi máu/MP.
- Thời gian hạ nhau của từng cặp nghề.

Đợt 3 chỉnh nhánh phụ trợ cho tới khi đạt 0.80 ± 0.05.

## 6. File dự kiến đụng tới
- Mới: `src/data/role-balance.js`, `scripts/simulate-balance.js`, `test/role-balance.test.js`.
- Sửa: `src/catalog/catalog-service.js`, `src/admin/admin-content-service.js`, `src/store/mysql-store.js` (nhiệm vụ, hấp thụ), `src/realtime/gameplay-service.js` (PK, rơi đồ, khống chế).
- FE: màn admin chỉnh hệ số (có thể để sau, dùng API trước); hiển thị khống chế ở 1D.

## 7. Nghiệm thu
- Không có bản ghi DB: thưởng giữ nguyên như hiện tại.
- Đặt `tuVi = 1.1` cho một nghề: nhiệm vụ và hấp thụ tăng 10%, thư và điểm danh không đổi.
- Gửi lại cùng `requestId` sau khi đổi cấu hình: kết quả như lần đầu.
- Cấu hình sai bị từ chối, game không dừng.
- Sát thương PK giảm đúng hệ số; sát thương lên quái không đổi.
- Khống chế lần 3 trong 10 giây không có tác dụng; client sửa gói tin không đi được khi bị `root`.
- Kiểm trên MySQL và Redis thật, gồm 2 instance: sửa cấu hình thì cả hai nhận số mới.

## 8. Rủi ro và câu hỏi mở
- Đồng bộ cấu hình giữa nhiều instance: cần xác nhận cơ chế `onCatalogChange` hiện có đủ chưa.
- Kiểm lại mọi đường cộng tu vi trước khi code, để không sót hoặc nhân hai lần.
- Hệ số thưởng khác nhau theo nghề khuyến khích chọn nghề theo thưởng; giữ chênh lệch nhỏ.
- **Cần duyệt:** có làm 1D trong đợt 1 không, hay tách thành đợt riêng?
