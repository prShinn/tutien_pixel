# Kịch bản ba nghề và linh căn

Người chơi chọn một nghề và một linh căn khi tạo nhân vật. Nghề quyết định bộ kỹ năng, tầm đánh và nhóm vũ khí. Linh căn quyết định hệ sát thương và màu hiệu ứng của cùng một kỹ năng. Đổi hệ không tạo bộ kỹ năng mới.

| Nghề | Vũ khí | Kỹ năng theo nghề |
| --- | --- | --- |
| Cận chiến | Đao, kiếm, thương | Áp sát, quét vòng, đâm xuyên |
| Cung thủ | Cung, nỏ | Bắn liên tiếp, bắn xuyên, lùi bắn |
| Pháp sư | Gậy, trượng, sách | Tụ khí, nổ vùng, dựng kết giới |

## Kỹ năng khởi đầu

**Ngũ Hành Kiếm / Khí** là kỹ năng cơ bản dùng chung. Cận chiến tung đường chém ngắn. Cung thủ phóng khí theo đường đạn. Pháp sư bắn khí từ pháp khí. Ba cách thể hiện dùng cùng quy tắc sát thương cơ bản: BE tính sát thương từ chỉ số của người đánh, gắn hệ theo linh căn đã lưu của nhân vật và áp dụng quy tắc phòng thủ của mục tiêu. Các hệ Kim, Mộc, Thủy, Hỏa, Thổ giữ nguyên danh tính kỹ năng, thay hệ sát thương và hiệu ứng tương ứng.

Kỹ năng theo nghề có mã ổn định dùng cho mọi linh căn. Hoạt ảnh phản ánh động tác và vũ khí, còn màu và hạt hiệu ứng phản ánh linh căn. Hiệu ứng tắt khi kết thúc đòn.

## Dữ liệu và nghiệm thu

- BE lưu nghề của nhân vật trong MySQL và trả về khi tạo, đăng nhập lại hoặc tải nhân vật. FE dùng nghề nhận được để hiển thị vũ khí và kỹ năng.
- BE kiểm tra nghề tại thao tác trang bị, học/lắp và thi triển kỹ năng. Catalog quyết định nhóm vũ khí và nghề của kỹ năng. BE lấy linh căn từ nhân vật đã lưu.
- Kỹ năng, trang bị và nhân vật hiện có cần bảng đối chiếu trước khi chuyển dữ liệu. Trường hợp chưa phân loại cần phương án chọn nghề lần đầu. Giữ vật phẩm trong túi khi trang bị đang mặc không còn hợp lệ. Chốt chính sách trước khi chạy migration.
- Nghiệm thu trên BE và MySQL thật: tạo đủ ba nghề, đăng nhập lại, kiểm tra tám loại vũ khí theo bảng, từ chối kỹ năng trái nghề và xác nhận Ngũ Hành Kiếm / Khí gây đúng hệ sát thương với từng linh căn.
