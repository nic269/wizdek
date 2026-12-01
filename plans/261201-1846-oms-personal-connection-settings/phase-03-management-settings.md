---
title: "Phase 3: Management settings"
status: completed
---

# Phase 3: Management settings

## Settings của OMS Management

- [x] Tạo panel riêng trong management-app.tsx. Hiển thị owner và đường dẫn SQLite chỉ đọc. Hiển thị tên connection, môi trường và target trước mỗi thay đổi. Cho cấu hình độc lập Allow writes, khóa dữ liệu OMS và S3-compatible storage.
- [x] Tái sử dụng schema direct-config.ts cho bucket, prefix, region, endpoint, path style, credentials tùy chọn và session token. Tái sử dụng vault cho secrets, ràng buộc ciphertext với target và mục đích. GET chỉ trả trạng thái đã cấu hình cho trường bí mật. Để trống khi sửa giữ giá trị cũ, thay/xóa là thao tác riêng. Kiểm tra owner, origin, revision, endpoint và phạm vi bucket/prefix phía server. Không đưa secrets vào client logs, audit, lỗi hoặc URL.
- [x] Thay nguồn dữ liệu của oms-secrets.ts và direct-storage.ts. Kiểm tra cả đường mã hóa khi cập nhật secret và đường giải mã khi reveal. S3 và R2 dùng chung hợp đồng storage hiện có. DB_TEXT/reconstructed CSV và logs hoạt động độc lập với storage. Khi thiếu tài nguyên, chỉ dẫn thẳng đến Settings của connection tương ứng.
- [x] Profile mới mặc định tắt ghi. Khi bật, kiểm tra lại ở prepare và execute phía server. Staging, production và custom cùng dùng Allow writes. Không hiển thị form backup hoặc yêu cầu bằng chứng restore.
- [x] Trong audit/operations.ts và audit/backups.ts tách identity và encrypted before-snapshot khỏi việc có external backup evidence. Giữ checksum, compare-and-swap, lịch sử, xác nhận production và recovery/receipt; không tạo bằng chứng backup giả cho bất kỳ môi trường nào. Tránh đổi cấu hình giữa prepare và execute dẫn tới ghi sai target.
- [x] Test form trên desktop/mobile, lưu riêng từng nhóm, thay/xóa secret, cô lập hai target, không lộ secret trên response. Test writes off/on, production và staging với cấu hình backup trống và tắt ghi sau prepare.
