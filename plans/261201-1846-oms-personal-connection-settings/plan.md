---
title: "oms-personal-connection-settings"
description: "Single-owner OMS connections and optional encrypted resource settings in Wizdek"
status: completed
priority: P1
effort: ""
tags: []
created: 2026-12-02
---

# Đơn giản hóa OMS Management trong Wizdek

## Kết quả

Owner chọn môi trường, nhập DB URL, OMS API URL và service token, bấm **Test & save** rồi xem logs. Profile đã biết API URL được điền sẵn. DB-only vẫn dùng được cho diagnostics. Settings của OMS Management quản lý cấu hình Wizdek theo connection. Site Config tiếp tục chỉnh dữ liệu của OMS đích.

## Các pha theo thứ tự

1. [Owner và dữ liệu điều khiển](./phase-01-start.md)
2. [Test & save và nhận diện môi trường](./phase-02-test-and-save.md)
3. [Settings, quyền ghi và tài nguyên tùy chọn](./phase-03-management-settings.md)
4. [Chuyển cấu hình cũ và nghiệm thu](./phase-04-migration-and-verification.md)

## Thay thế bảy biến

| Biến hiện tại | Nơi chịu trách nhiệm sau chuyển đổi |
|---|---|
| OMS_ALLOWED_WIZDEK_USER_IDS | Một Wizdek user ID cố định trong control DB, thiết lập một lần qua công cụ local |
| OMS_ACCESS_POLICY_JSON | Server chỉ cho owner dùng các chức năng quản lý |
| OMS_PROFILE_SCOPES_JSON | Scope của profile, mặc định toàn DB cho connection cá nhân mới, giữ scope cũ khi chuyển |
| OMS_TARGET_BINDINGS_JSON | Binding đã kiểm tra và phân loại môi trường trong control DB |
| OMS_WRITES_ENABLED | Allow writes theo connection |
| OMS_BACKUP_EVIDENCE_JSON | Bỏ điều kiện khai báo backup cho mọi môi trường. Snapshot tự động của operation vẫn phục vụ đối chiếu và khôi phục. |
| OMS_DIRECT_RESOURCES_JSON | Khóa dữ liệu OMS và cấu hình S3/R2 tùy chọn, mã hóa trong control DB |

Giữ OMS_PROFILE_ENCRYPTION_KEY ngoài control DB để mở vault sau restart. Dùng mặc định OMS_CONTROL_DB_PATH, Settings hiển thị đường dẫn thực, giữ env override cho volume riêng. Giữ cơ chế xác thực session, public origin và network policy của Wizdek. Không đổi source, endpoint, schema hay deployment của OMS.

## Nghiệm thu

- [x] Chạy và restart Wizdek khi cả bảy biến đều vắng mặt. Owner dùng được cả connection mới và profile đã chuyển.
- [x] Test & save từ chối cặp DB/API lệch, token sai và giữ nguyên revision cũ khi lỗi.
- [x] Logs hoạt động trước khi cấu hình khóa/S3. Reveal và tải file từ object storage hoạt động sau khi cấu hình riêng từng tính năng.
- [x] Kiểm tra quyền, phân loại production, Allow writes và khôi phục operation cũ bằng fixture. Không cần kết nối tài khoản thật để nghiệm thu local.

Production và staging cùng dùng công tắc Allow writes theo connection. Người dùng không phải nhập thông tin backup.

## Kết quả ngày 02/12/2026

Đã import một profile local, hai revision và cấu hình tài nguyên vào control DB. So sánh trước và sau import xác nhận dữ liệu profile, operation, snapshot và audit được bảo toàn. Hai tiến trình mới đọc thành công vault và Settings sau khi bỏ bảy biến khỏi .env. Profile chuyển đổi bắt đầu với Allow writes tắt.

Bộ kiểm tra gồm 110 unit test, 21 integration test trên PostgreSQL 17 dùng riêng cho test và 22 Playwright test trong browser harness có API giả lập, bao gồm Settings ở 390px và 1280px. TypeScript, kiểm tra ranh giới module và production build của Wizdek đều đạt. Các kiểm tra không gọi OMS hoặc S3 thật.
