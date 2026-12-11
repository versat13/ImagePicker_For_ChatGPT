# Image Picker for ChatGPT プライバシーポリシー

最終更新日: 2026年12月11日（v1.0.0）

Image Picker for ChatGPT（以下「本拡張機能」）は、ChatGPTの会話ページに表示された画像を利用者が選び、ZIPファイルとして保存するためのChrome拡張機能です。本拡張機能はOpenAIとは関係のない非公式ツールです。

## 1. 取り扱う情報

本拡張機能は、利用者がパネルを開いて操作したときに、表示中のChatGPTの会話ページから次の情報を読み取ります。

- 会話の各ターンの質問文と送信時刻（ターン一覧の表示に使用）。ChatGPTのページ自身が表示のために読み込む会話データを、ログイン中のセッションでChatGPTのサーバーから読み取ります。ログインに使う情報はこの読み取りにだけ使い、保存も外部への送信もしません
- 回答内の画像のURL、代替テキスト（alt）、見出し、説明文、出典リンク
- 利用者が保存を選んだ画像のデータ

読み取った情報は、パネルへの表示と、利用者のパソコンに保存するZIPファイル（画像と対応表 `_index.md`）の作成にだけ使います。

画像を読み取るため、本拡張機能はChatGPTの画面を自動でスクロールし、カルーセルの送りボタン、ファイルのプレビュー、一覧の「ほか◯件」などを押すことがあります。メッセージの送信や会話の変更は行いません。

## 2. 外部への送信

本拡張機能は、読み取った情報を開発者のサーバーを含むどこにも送信しません。解析ツール、広告、トラッキングは使用していません。

画像を保存するとき、本拡張機能は画像の配信元（ChatGPTのサーバー、または参考画像を配信しているWebサイト）に画像ファイルを要求します。これは、ブラウザがページに画像を表示するときと同じ種類の通信です。ChatGPT以外のサイトの画像は、利用者がオプション画面で許可したサイトに限って、本拡張機能が配信元から直接取得します。このとき、そのサイトのCookieなどのログイン情報は送信しません。

## 3. 端末に保存する情報

本拡張機能がブラウザに保存するのは、サムネイルの列数、ZIP内のフォルダ分け、表示する画像の種類などの表示設定だけです。会話の内容や画像は保存しません。設定は本拡張機能を削除すると消去されます。

## 4. 第三者への提供

本拡張機能は、取り扱う情報を販売、共有、または第三者へ提供しません。情報の利用は、上記1に記載した利用者向けの機能に限られます。

## 5. 権限について

- `storage`: 表示設定を保存するため
- ChatGPT関連のサイト（chatgpt.com、chat.openai.com、oaiusercontent.com）へのアクセス: 会話ページで動作し、ChatGPTが表示する画像を取得するため
- すべてのhttpsサイトへのアクセス（任意・初期状態では無効）: 配信元の設定によりページから直接取得できない参考画像を取得するため。利用者がオプション画面で許可した場合だけ有効になり、いつでも取り消せます

## 6. 変更

本ポリシーを変更する場合は、このページを更新し、変更日を記載します。取り扱う情報の範囲を広げる場合は、拡張機能の画面内でもお知らせします。

## 7. お問い合わせ

https://github.com/versat13/ImagePicker_For_ChatGPT/issues

---

# Privacy Policy (English)

Last updated: December 11, 2026 (v1.0.0)

Image Picker for ChatGPT ("the extension") lets you select images shown in a ChatGPT conversation and save them as a ZIP file. It is an unofficial tool and is not affiliated with OpenAI.

**What the extension handles.** When you open its panel, the extension reads the following from the ChatGPT conversation page you are viewing: the question text and send time of each turn (read from ChatGPT's own server using your existing logged-in session, the same conversation data the page itself loads; session credentials are used only for this request and are never stored or sent elsewhere), and each image's URL, alt text, heading, caption and source link. It also handles the data of the images you choose to save. This information is used only to display the panel and to create the ZIP file (images and an `_index.md` list) saved on your computer. To read images, the extension may scroll the ChatGPT page and click its carousel buttons, file previews and "show more" buttons; it never sends messages or changes conversations.

**No transmission.** The extension does not send any of this information anywhere, including to the developer. It contains no analytics, advertising or tracking. To save an image, the extension requests the image file from the server that hosts it (ChatGPT's servers or the website hosting a reference image), the same kind of request a browser makes to display the image. Images from websites other than ChatGPT are fetched by the extension only from sites you allow on the options page, and without sending that site's cookies.

**Local storage.** Only display settings (such as the number of columns and the ZIP folder layout) are stored in your browser. Conversation content and images are not stored. The settings are deleted when you remove the extension.

**No sharing.** The extension does not sell, share or transfer any data to third parties. Data is used only for the user-facing features described above.

**Permissions.** `storage` saves your display settings. Access to ChatGPT sites (chatgpt.com, chat.openai.com, oaiusercontent.com) lets the extension run on the conversation page and fetch the images ChatGPT displays. Access to all https sites is optional and off by default. It is enabled only if you grant it on the options page, so that reference images whose hosts block direct requests from the page can be fetched. You can revoke it at any time.

**Changes.** If this policy changes, this page will be updated with a new date. If the extension starts handling more kinds of data, you will also be notified in the extension's interface.

**Contact.** https://github.com/versat13/ImagePicker_For_ChatGPT/issues
