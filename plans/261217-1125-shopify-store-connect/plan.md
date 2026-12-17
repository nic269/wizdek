# Đơn giản hóa Connect store trong Wizdek

## Giai đoạn 1 đã chốt ngày 17/12/2026

Wizdek chạy độc lập. Dùng app riêng đã tạo trên Shopify, không xây Public App, không triển khai JWT hay màn hình embedded. Không tự cài app, cấp thêm scopes hay chuyển đổi token đang hoạt động. Phần tổng hợp phương thức bên dưới là tài liệu tham khảo.

### Trải nghiệm kết nối

1. Nhập tên ngắn hoặc domain. Nếu có đúng một app trong workspace thì chọn sẵn. Khi có nhiều app, người dùng chọn theo tên. Khi chưa có app, hiển thị ngay Client ID và Client secret. Tên app có thể tự lấy từ shop. Lưu app mã hóa một lần kể cả khi bước kết nối tiếp theo gặp lỗi. Không tự thay secret khi trùng client ID.
2. Hiện lựa chọn **Same organization** và **Different organizations** theo quan hệ giữa app và shop trong Shopify. Dùng lại lựa chọn của kết nối trước khi có thể, luôn cho sửa. Quyền collaborator không xác định quyền sở hữu.
3. Cùng tổ chức và đã cài app thì **Connect store** lấy token bằng client credentials, tự lấy lại khi gần hết hạn. Hỗ trợ nhiều domain theo lô 10, giữ các shop lỗi để thử lại. Khác tổ chức thì hiển thị redirect URL, scopes và **Continue to Shopify** cho từng shop. Người thao tác cần quyền cài app và phiên Wizdek trong cùng trình duyệt. App custom dùng đúng phạm vi distribution của Shopify.
4. Giữ environment rõ ràng, mặc định Production cho store mới trong drawer. Đưa token dán tay vào Advanced, mở đúng phương thức khi reconnect. Dùng tên Shopify nếu chưa đặt tên riêng.

### Backend và vận hành

- Kiểm tra stores:manage và workspace. Xác minh app, shop, HMAC, state một lần trong 10 phút và phiên người kết nối. Lưu lựa chọn tên và môi trường cùng token đã kiểm tra. OAuth do Wizdek khởi tạo phải có state. Khi hủy giữ nguyên kết nối đang chạy.
- OAuth mới mặc định EXPIRING, lưu cặp token mã hóa cùng thời hạn Shopify trả về. Giữ dữ liệu và cấu hình app cũ. Không dùng token thủ công cho cơ chế tự gia hạn.
- Gia hạn theo nhu cầu trước 5 phút và quét hằng ngày cho refresh token còn tối đa 7 ngày. Khóa theo store, kiểm tra lại sau khi có khóa, ghi cả cặp trong transaction. Tách lỗi tạm thời để thử lại và lỗi bị từ chối để yêu cầu reconnect. Không phát lại mutation.
- Chạy migration trước khi triển khai. Kiểm tra worker pg-boss, redirect URL và IP allowlist. Chỉ dùng fake Shopify và PostgreSQL độc lập cho QA local. Kiểm chứng trên dev store khi có quyền riêng.

### Tiêu chí nghiệm thu

App đã lưu cùng tổ chức chỉ cần nhập shop, kiểm tra app và môi trường rồi Connect. Kiểm tra desktop/mobile, app mới, trùng app, nhiều shop, OAuth sai state, replay, reconnect, quyền, lỗi và cạnh tranh giữa request với lịch gia hạn. Không log credential hoặc trả secret về danh sách app.

## Shopify đang hỗ trợ gì

Shopify mô tả [ba OAuth grant cho Admin API](https://shopify.dev/docs/apps/build/authentication-authorization). Cả ba đều dùng `POST https://{shop}.myshopify.com/admin/oauth/access_token`. Hai biến thể client credentials có điều kiện khác nhau. Sau khi có token, backend gửi `X-Shopify-Access-Token` khi gọi Admin GraphQL. App phải được cài và được cấp quyền trên shop.

| Trường hợp | Cách lấy token | Cách duy trì | Áp dụng cho Wizdek |
|---|---|---|---|
| App và store cùng tổ chức Shopify | [Client credentials với secret](https://shopify.dev/docs/apps/build/authentication-authorization/client-credentials-grant) dùng `grant_type=client_credentials`, `client_id`, `client_secret` | Khoảng 24 giờ, gọi lại cùng grant trước khi hết hạn | Ưu tiên cho app nội bộ, kể cả nhiều shop. Scopes theo installation, Shopify bỏ qua tham số scope gửi vào grant này. |
| Public distribution đã được cài trên store, kể cả ngoài tổ chức | [Client credentials với client assertion](https://shopify.dev/docs/apps/build/authentication-authorization/application-only-access-tokens) dùng client ID và JWT ngắn hạn ký phía server, public key đã đăng ký trên Dev Dashboard | Tối đa 1 giờ với public app, ký assertion mới để xin lại, không có refresh token. Với các app khác vẫn giới hạn cùng tổ chức và 24 giờ | Cân nhắc sau nếu Wizdek quản lý public app. Cần quản lý khóa ký và xác minh quyền gắn installation vào workspace. Biết domain không chứng minh quyền sở hữu. |
| Wizdek chạy độc lập, app cài trên shop khách hàng | [Authorization code](https://shopify.dev/docs/apps/build/authentication-authorization/authenticate-standalone-apps). Merchant duyệt trên Shopify, callback trả code, server đổi bằng client ID, secret, code và `expiring=1` cho offline | Lưu và xoay cặp access/refresh token | Luồng chính cho app cài ngoài tổ chức chạy độc lập. Cần cấu hình redirect URI đúng và đủ quyền cài app. |
| App chạy bên trong Shopify Admin | [Token exchange](https://shopify.dev/docs/apps/build/authentication-authorization/cli-app-authentication). Lấy ID token mới từ App Bridge, xác minh rồi đổi với `grant_type=urn:ietf:params:oauth:grant-type:token-exchange` và `subject_token_type=urn:ietf:params:oauth:token-type:id_token` | Chọn offline có expiry cho background hoặc online cho từng nhân viên | Chỉ đưa vào giao diện khi có điểm vào embedded thực sự. Wizdek có adapter nhận ID token nhưng drawer standalone không có phiên App Bridge. |
| Custom app cũ được tạo trong Shopify Admin | [Token Shopify cấp khi cài](https://shopify.dev/docs/apps/build/authentication-authorization/legacy/admin-custom-apps). Dán token đã có, kiểm tra rồi lưu. Không có bước đổi OAuth | Không tự hết hạn. Có thể bị thu hồi hoặc mất hiệu lực khi gỡ app | Giữ tương thích. Shopify đã ngừng cho tạo mới kiểu này. Không nhận diện token vĩnh viễn bằng tiền tố `shpat_` vì token có hạn cũng dùng tiền tố đó. |

### Phân biệt cấp mới, gia hạn và chuyển đổi

- [Offline và online](https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens) là chế độ sử dụng. Offline có hạn thường sống 1 giờ, refresh token ban đầu 90 ngày. Dùng thời hạn Shopify thực trả. Khi refresh bằng `grant_type=refresh_token`, lưu nguyên tử cả hai token mới và hai mốc hết hạn. Với store ít hoạt động, hẹn refresh trước khi refresh token hết hạn. Online tối đa 24 giờ, kết thúc sớm theo phiên đăng nhập và quyền nhân viên. Dùng offline cho lịch chạy, webhook và tác vụ độc lập.
- [Token exchange để chuyển đổi](https://shopify.dev/docs/apps/build/authentication-authorization/migrate-to-expiring-offline-access-tokens) có thể nhận một offline token không hết hạn đủ điều kiện làm `subject_token` cùng thông tin app. Đổi trực tiếp làm mất hiệu lực token cũ cho Admin API. Một hướng khác là xin token có hạn trong lần ủy quyền kế tiếp. Không tự động đổi hàng loạt hoặc suy ra mọi token dán tay đều chuyển được.
- [Xoay client secret](https://shopify.dev/docs/apps/build/authentication-authorization/manage-credentials) có quy trình riêng cho việc cấp lại token liên kết với secret mới. [Delegate token](https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens#delegate-access-tokens) thu hẹp quyền từ offline token sẵn có. Cả hai đều cần kết nối từ trước.
- [Managed installation](https://shopify.dev/docs/apps/build/authentication-authorization#shopify-managed-installation) quản lý khâu cài đặt và đồng ý scopes. [Direct API access](https://shopify.dev/docs/apps/build/cli-for-apps/app-configuration) phục vụ bề mặt embedded. Những cơ chế này không cung cấp một credential độc lập cho worker Wizdek. Storefront, Customer Account, Partner API và đăng nhập Shopify CLI có mục đích khác.

### Các mốc cần kiểm tra trước khi triển khai

- [Token có hạn](https://shopify.dev/docs/apps/build/authentication-authorization/migrate-to-expiring-offline-access-tokens) bắt buộc với public app tạo từ 01/04/2026 và custom hoặc merchant-created app mới từ 01/12/2026 khi dùng offline. Từ 01/01/2027 public app vẫn dùng offline token không hết hạn bị gỡ khỏi danh sách và chặn cài mới. Những lần cài hiện hữu vẫn hoạt động theo thông báo này. Không áp mốc đó cho custom app cũ.
- [IP allowlist](https://shopify.dev/docs/apps/build/security/credentials-and-data/restrict-api-access-to-your-ip-addresses) áp dụng cho các request Admin API. Custom app tạo sau 20/11/2026 cần cấu hình trước khi cài ngoài tổ chức. Từ 01/01/2027 yêu cầu áp dụng cả với custom app cũ đã cài ngoài tổ chức. Với public app thiếu allowlist, Shopify công bố thu hồi quyền API và gỡ app vào 15/01/2027. Kiểm kê IP đi ra thực tế của từng dịch vụ gọi Shopify. Đổi được token nhưng kiểm tra shop trả 403 có thể do IP.
- [Custom distribution](https://shopify.dev/docs/apps/launch/distribution/select-distribution-method) thường giới hạn một shop khách hàng hoặc nhiều shop cùng Plus organization. Muốn dùng một app cho nhiều merchant độc lập cần đánh giá [public distribution và quy trình duyệt](https://shopify.dev/docs/apps/launch/distribution). Trường hợp merchant tự tạo app trong tổ chức của mình và đã cài vào shop cùng tổ chức có thể dùng client credentials với secret nếu merchant cho phép lưu credential trong Wizdek.
