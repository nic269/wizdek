---
title: "Phase 2: Test and save"
status: completed
---

# Phase 2: Test and save

## Test & save và binding

- [x] Tái sử dụng add-connection.tsx, connection-editor.tsx, profiles/repository.ts và oms-api/client.ts. Test DB bằng read-only probe, sau đó gọi /identity khi có API URL + token. Duy trì kiểm tra fingerprint và marker khi có, cùng tương thích bridge cũ đang được hỗ trợ. Không suy ra URL từ token.
- [x] Lưu binding đã xác minh cùng revision trong một giao dịch. Chỉ commit sau khi cả hai bước thành công. DB-only hiển thị trạng thái chưa kết nối API. Giữ kiểm tra fingerprint lúc gửi command và đối chiếu trước các thao tác hiện có.
- [x] Chuyển các lookup targetBindings trong repository, target/context.ts và audit sang dữ liệu local. Khi DB đã được biết là production, alias hoặc profile mới cùng target vẫn là production. Target chưa nhận diện cần khai báo môi trường rõ ràng, không tự coi là staging.
- [x] Khi đổi target, tách khỏi resource và quyền ghi của target cũ, kiểm tra pending operation và stale revision. Test sai token, lệch DB/API, hai lần Save đồng thời và production alias.
