# Image Picker for ChatGPT & Gemini プライバシーポリシー

最終更新日: 2026年12月19日（v1.4.1）

Image Picker for ChatGPT & Gemini（以下「本拡張機能」）は、ChatGPTまたはGeminiの会話ページに表示された画像を利用者が選び、ZIPまたは個別ファイルとして保存するためのChrome拡張機能です。本拡張機能はOpenAI・Googleとは関係のない非公式ツールです。

## 1. 取り扱う情報

Geminiではパネルを開く前から、ページ内で画像関連の通信と画像要素の変化を監視し、Googleの画像URLと表示用の一時URL・識別子の対応をページのメモリに保持します。これはダウンロード用画像の取得に使います。ページを再読み込みすると対応表は破棄されます。

本拡張機能は、表示中のChatGPTまたはGeminiの会話ページから次の情報を読み取ります。

- 会話の各ターンの質問文と送信時刻（取得できる場合。ターン一覧の表示に使用）。ChatGPTのページ自身が表示のために読み込む会話データを、ログイン中のセッションでChatGPTのサーバーから読み取ります。ログインに使う情報はこの読み取りにだけ使い、保存も外部への送信もしません
- 回答内の画像のURL、代替テキスト（alt）、見出し、説明文、出典リンク
- 保存や動作チェックで取得する画像データ、ファイル名、寸法、形式、画像識別子、生成日時（取得可能な場合）、重複確認や命名用に計算したハッシュ値

読み取った情報は、表示、動作チェック、個別保存、利用者のパソコンに保存するZIPファイル（画像と対応表 `_index.md`）の作成にだけ使います。

画像を読み取るため、本拡張機能はChatGPTやGeminiの画面を自動でスクロールし、カルーセルの送りボタン、ファイルのプレビュー、一覧の「ほか◯件」などを押すことがあります。メッセージの送信や会話の変更は行いません。

## 2. 外部への送信

本拡張機能は、読み取った情報を開発者や外部の分析サービスに送信しません。解析ツール、広告、トラッキングは使用していません。

画像の保存や動作チェックのとき、本拡張機能は画像の配信元（ChatGPTやGoogleのサーバー、または参考画像を配信しているWebサイト）に画像ファイルを要求します。これは、ブラウザがページに画像を表示するときと同じ種類の通信です。サービス関連の画像取得にはログイン中のCookieを使う場合があります。外部の参考画像はまずCookieなしで直接取得し、拡張機能による代理取得は許可されたサイトに限ります。

## 3. 端末に保存する情報

本拡張機能がブラウザに保存するのは、サムネイルの列数、ZIP内のフォルダ分け、表示する画像の種類や命名テンプレート、保存形式などの設定だけです。会話の内容や画像は保存しません。設定は本拡張機能を削除すると消去されます。

## 4. 第三者への提供

本拡張機能は、取り扱う情報を販売、共有、または第三者へ提供しません。情報の利用は、上記1に記載した利用者向けの機能に限られます。

## 5. 権限について

- `storage`: 表示・保存設定を保存するため
- Gemini関連のサイト（gemini.google.com、*.googleusercontent.com、lh3.google.com）へのアクセス。画像の取得元を識別して画像を取得するため
- ChatGPT関連のサイト（chatgpt.com、chat.openai.com、oaiusercontent.com）へのアクセス: 会話ページで動作し、ChatGPTが表示する画像を取得するため
- すべてのhttpsサイトへのアクセス（任意・初期状態では無効）: 配信元の設定によりページから直接取得できない参考画像を取得するため。利用者がオプション画面で許可した場合だけ有効になり、いつでも取り消せます

## 6. 変更

本ポリシーを変更する場合は、このページを更新し、変更日を記載します。取り扱う情報の範囲を広げる場合は、拡張機能の画面内でもお知らせします。

## 7. お問い合わせ

https://github.com/versat13/ImagePicker_For_ChatGPT/issues

---

# Privacy Policy (English)

Last updated: December 19, 2026 (v1.4.1)

Image Picker for ChatGPT & Gemini ("the extension") lets you select images shown in ChatGPT or Gemini conversations and save them individually or as a ZIP file. It is an unofficial tool and is not affiliated with OpenAI or Google.

**What the extension handles.** On Gemini, starting at page load, the extension observes image requests and image elements. It maps temporary URLs and IDs to Google image URLs in page memory to retrieve download versions. Reloading clears these mappings. The extension reads questions, available timestamps, image URLs, alt text, headings, captions and links. On ChatGPT it can request conversation data using your signed-in session. For downloads and diagnostics it processes images, available filenames, IDs, creation dates, dimensions and formats. It computes hashes for naming and duplicate detection. These data support the panel, checks, individual downloads and ZIP exports with an index. To read images, the extension may scroll the ChatGPT or Gemini page and click its carousel buttons, file previews and "show more" buttons; it never sends messages or changes conversations.

**Network requests.** The extension requests images from ChatGPT, Google and image hosts. Service requests may use login cookies. External reference images are requested without cookies and background retrieval requires site permission. No conversation data or images are sent to the developer. There are no ads, analytics or tracking services.

**Local storage.** Only display and download settings (such as the number of columns and the ZIP folder layout) are stored in your browser. Conversation content and images are not stored. The settings are deleted when you remove the extension.

**No sharing.** The extension does not sell, share or transfer any data to third parties. Data is used only for the user-facing features described above.

**Permissions.** `storage` saves your display and download settings. Access to ChatGPT sites (chatgpt.com, chat.openai.com, oaiusercontent.com) lets the extension run on the conversation page and fetch the images ChatGPT displays. Access to gemini.google.com, *.googleusercontent.com and lh3.google.com allows it to identify and fetch Gemini images. Access to all https sites is optional and off by default. It is enabled only if you grant it on the options page, so that reference images whose hosts block direct requests from the page can be fetched. You can revoke it at any time.

**Changes.** If this policy changes, this page will be updated with a new date. If the extension starts handling more kinds of data, you will also be notified in the extension's interface.

**Contact.** https://github.com/versat13/ImagePicker_For_ChatGPT/issues
