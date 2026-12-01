---
title: "Phase 1: Start"
status: completed
---

# Phase 1: Start

## Owner và control store

- [x] Tái sử dụng bảng metadata trong control store cho owner duy nhất, binding và settings theo profile/target. Công cụ import một lần đánh dấu phiên bản migration. Dùng giao dịch và owner lock hiện có. Không thay khóa vault hay tạo lại control DB.
- [x] Cài mới dùng công cụ local để gán Wizdek user ID một lần. Khi nâng cấp dùng ID duy nhất từ cấu hình cũ, nếu có nhiều ứng viên thì yêu cầu chọn rõ. Trang chưa gán owner từ chối truy cập. Không cấp quyền cho người đăng nhập đầu tiên hoặc mọi tài khoản có role Owner.
- [x] Thay kiểm tra env trong identity/wizdek-session.ts, identity/access-policy.ts và profiles/scope-ceiling.ts bằng kiểm tra owner phía server cho cả route hiện có lẫn Settings. Giữ giới hạn account đã lưu của profile cũ. Scope mới dùng quyền DB thực tế.
- [x] Test owner, session hết hạn, user thứ hai và request gọi API trực tiếp. Migration lặp lại giữ nguyên owner và dữ liệu.
