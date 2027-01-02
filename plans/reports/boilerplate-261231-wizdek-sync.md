# Đối chiếu Wizdek với Wizloft Boilerplate

**Nên đồng bộ có chọn lọc.** Wizdek được tạo với profile SaaS, gồm app và API theo [receipt](../../boilerplate.receipt.json). Từ bản gốc `b816109` đến bản local `c76cbc0`, boilerplate có 83 commit, 558 file thay đổi và 15 migration mới. Trong đó 58 commit chưa có trên `origin/main` tại thời điểm kiểm tra. Đối chiếu này dùng code đã commit, bỏ qua các bản thiết kế đang sửa.

## Nên làm trước

1. **Phân quyền theo tổ chức.** [Schema Wizdek](../../packages/database/prisma/schema.prisma) liên kết membership và invitation với role qua `roleId`. Boilerplate có migration `20261216180000_tenant_role_integrity` kiểm tra cả tổ chức sở hữu role. Nên kiểm tra dữ liệu hiện có ở chế độ chỉ đọc rồi viết migration riêng, sao lưu trước khi áp dụng. Test việc gán role khác tổ chức, xóa role đang có lời mời và hai quản trị viên sửa cùng lúc.
2. **Lời mời và khôi phục tài khoản.** [Wizdek](../../packages/auth/src/invitations.ts) đã kiểm tra email, trạng thái và bảo vệ vai trò thành viên đang hoạt động. Khi chấp nhận, điều kiện cập nhật chỉ xét ID và trạng thái pending. Tham khảo `25f7446`, `0ec8dc1`, `cd971c5` và `ef17518` để kiểm tra lại phiên và phiên bản lời mời ngay trong giao dịch. Test gửi lại đồng thời với chấp nhận, gửi mail thất bại và link reset cũ sau khi đổi email. Giữ cơ chế thu hồi phiên sau reset đã có trong [auth options](../../packages/auth/src/auth-options.ts).
3. **Theo dõi DB và worker.** Áp dụng phần đo truy vấn chậm của `1d122f8` cho [Prisma client](../../packages/database/src/client.ts). Ghi thời gian, model, số kết nối chờ và độ trễ event loop, tránh nội dung SQL và tham số. Đo riêng pg-boss và kết nối trực tiếp tới OMS vì chúng không đi qua Prisma. Đo tải trước khi đặt giới hạn pool hay timeout cho tác vụ dài.

## Nên làm tiếp theo nhu cầu

- [Rate limit](../../packages/api/src/rate-limit.ts) đã có cửa sổ một giờ. Tham khảo `bb27661` để dọn bản ghi cũ theo lô nhỏ trong lịch bảo trì hiện có nếu bảng tăng liên tục. Tránh thêm vòng polling. Chỉ nhập phần phân trang thành viên của `af974b4` khi danh sách lớn.
- Tham khảo `a1f8a9a` và `17e67b5` để kiểm tra peer dependency và Prisma trong CI. Wizdek đã có frozen install, audit High và sinh Prisma Client. Giữ các bước kiểm tra OMS riêng.

## Không chép nguyên khối

- Bản boilerplate local còn khóa Better Auth 1.7.13, domutils 3.2.2, es-toolkit 1.49.0 và mysql2 3.24.6. Cần cập nhật riêng tại nguồn. Hai dự án cũng đã tạo bảng rate limit bằng hai migration khác nhau.
- [Proxy Wizdek](../../apps/app/proxy.ts) xử lý đăng nhập và Shopify launch. [Next config](../../apps/app/next.config.ts) chuyển tiếp API bằng rewrites. Bản sửa ngắt kết nối `474b660` áp dụng cho proxy dùng fetch nên không thể chép trực tiếp.
- Giữ nguyên worker Flow, Functions, Shopify, OMS và giao diện hiện tại. Worker riêng của boilerplate, notification center, file riêng tư, service account và webhook delivery cần quyết định sản phẩm cùng kế hoạch vận hành riêng. Generator, Docs và Storybook nằm ngoài profile đã tạo.
