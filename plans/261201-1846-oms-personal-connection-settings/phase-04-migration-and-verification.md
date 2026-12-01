---
title: "Phase 4: Migration and verification"
status: completed
---

# Phase 4: Migration and verification

## Chuyển đổi và nghiệm thu

- [x] Trước cutover, backup nhất quán SQLite bằng công cụ control-store hiện có và giữ nguyên vault key. Kiểm kê số profile, revision, pending operations và binding bằng metadata. Chạy dry-run migration chỉ in ID/trạng thái.
- [x] Import một lần khi cấu hình cũ còn sẵn. Giữ profile ID, revision, scope, binding production, lịch sử backup đã lưu, snapshots, receipts và audit. Ánh xạ resources bằng fingerprint đã kiểm tra. Giữ trạng thái ghi theo quyền thực tế từng profile; trường hợp mơ hồ để tắt. Dừng và báo target không khớp, không gán secret theo tên hiển thị. Dùng transaction, xử lý chạy lại không ghi đè cấu hình mới.
- [x] Thử trên bản sao control DB trước. Xử lý operation đang chờ bằng cơ chế recovery hiện có trước cutover hoặc chứng minh tiếp tục được trên revision cũ. Dry-run và migrate không thực hiện command tới OMS. Nếu thất bại, quay về bản ứng dụng, control DB và cấu hình cũ như một bộ trước khi mở lại traffic.
- [x] Sau khi đối chiếu import, bỏ cả bảy biến khỏi cấu hình chạy, ví dụ env và hướng dẫn setup. Legacy reader chỉ thuộc công cụ import. Chạy thử cold start và restart khi các biến vắng mặt, xác minh profile cũ vẫn giải mã được với khóa hiện hữu.
- [x] Từ apps/app chạy pnpm check-types, pnpm test:oms, pnpm test:oms:integration, pnpm test:oms:e2e và pnpm check:oms-isolation với PostgreSQL fixture, API và storage test doubles. Báo riêng kết quả unit, integration và UI. Không suy ra kết quả staging/production từ fixture.
