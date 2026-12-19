# Image Picker for ChatGPT & Gemini

<img src="extension/icons/128.png" width="64" alt="">

https://chromewebstore.google.com/detail/image-picker-for-chatgpt/johcjicgkaenkkkalgpbmaheklcnjfbj

ChatGPTとGeminiの会話に出てきた画像を、ターン（質問と回答の1往復）ごとに選んで、ZIPまたは個別ファイルで保存するChrome拡張機能のソースコードです。

> **配布は Chrome ウェブストアのみです**
>
> ChatGPTはOpenAIの商標です。

[English](#english)

## できること

- **Gemini対応（v1.4.1）** 生成画像のダウンロード用URLを優先し、取得できなければ代替画像を保存します。保存後に再試行できます。保存形式とファイル名のプリセットも選べます。

- **会話をターンで一覧**：送信時刻（取得できる場合）と質問文でターンを一覧表示し、クリックしたターンの画像を読み込みます
- **画面外のターンにも対応**：ChatGPTがまだ読み込んでいない古いターンは、クリックしたときだけ会話をさかのぼって取得し、取得後は元の表示位置に戻します
- **いろいろな形の画像**：画像生成の結果（シリーズの全枚数）、ディープリサーチや画像検索の写真・図（カルーセルも最後まで）、コード実行などで作られた画像ファイル、リンクのサムネイル、自分が添付した画像。高解像度版があれば優先して保存します
- **選んで整理して保存**：種類（生成・Web画像・リンク・添付）やキーワードで絞り込み、Shift+クリックで範囲選択、拡大プレビュー
- **わかりやすいZIP**：種類別（またはターン別）のフォルダに分け、ファイル名には回答の見出し・質問文・元のファイル名を使います。画像と見出し・出典リンクの対応表（`_index.md`）も同梱します
- **日本語・英語**：ブラウザの言語で自動で切り替わります

使い方の詳細は [extension/README.txt](extension/README.txt) にあります。

## 動作について

画像を読み取るため、拡張機能がChatGPTの画面を自動でスクロールし、カルーセルの送りボタンやファイルのプレビューなどを押します。メッセージの送信や会話の変更は行いません。

## プライバシー

Geminiではページ読み込み時から画像の取得元をメモリ上で追跡します。会話や画像を開発者に送信しません。処理はすべてブラウザの中で行い、保存するのは表示・保存の設定だけです。詳しくは [プライバシーポリシー](PRIVACY.md) を参照してください。

## 構成

| パス | 内容 |
|---|---|
| `extension/manifest.json` | 拡張機能の設定（Manifest V3） |
| `extension/content.js` | ChatGPTとGeminiのページで動く本体（ターン一覧・画像の読み取り・パネル・ZIP作成） |
| `extension/gemini_hook.js` | Geminiで表示用の画像と取得元URLを対応付ける処理 |
| `extension/background.js` | 外部サイトの画像の取得代行、ツールバーのアイコン |
| `extension/options.html`, `options.js` | オプション画面（外部サイトの画像の取得許可） |
| `extension/_locales/` | 表示文言（日本語・英語） |
| `PRIVACY.md` | プライバシーポリシー |

## 不具合の報告・要望

[Issues](https://github.com/versat13/ImagePicker_For_ChatGPT/issues) からお寄せください。ChatGPTやGeminiの画面仕様が変わると、一時的に正しく動作しなくなることがあります。

## ライセンス

オープンソースのライセンスは付けていません。著作権は作者に帰属します（All rights reserved）。ソースコードは閲覧用に公開しているもので、許可なく再配布や改変版の配布をすることはできません。

---

## English

Source code of a Chrome extension that lets you pick images from your ChatGPT and Gemini conversations turn by turn and save them individually or as a ZIP file — deep research reference images, generated images, and image files created by code.

> **Distributed only through the Chrome Web Store.**
>
> ChatGPT is a trademark of OpenAI.

### Features

- **Gemini support (v1.4.1)** includes retries for images saved from a fallback source, output format selection and filename presets.

- **Browse by turn**: every turn is listed with its send time (when available) and your question. Click a turn to load its images.
- **Off-screen turns**: older turns ChatGPT hasn't loaded yet are fetched only when you click them, and ChatGPT is returned to where you were.
- **Many kinds of images**: image generation results (every image in a series), deep research and image search photos (including carousels), image files created by code, link thumbnails, and images you attached. Higher-resolution versions are used when available.
- **Select and organize**: filter by type (Generated, Web, Links, Attached) or keyword, Shift+click to select a range, and preview images.
- **Organized ZIP**: folders by type (or by turn), file names from headings, questions or original file names, plus an index file (`_index.md`) mapping each image to its heading and source link.
- **English and Japanese**: follows your browser language.

### How it works

To read images, the extension scrolls the ChatGPT page and clicks its carousel buttons and file previews. It never sends messages or changes conversations.

### Privacy

On Gemini, image URL tracking starts at page load and uses in-memory mappings. Conversation content and images are never sent to the developer. See the [privacy policy](PRIVACY.md).

### Issues

Please report problems on [Issues](https://github.com/versat13/ImagePicker_For_ChatGPT/issues).

### License

No open-source license is granted. All rights reserved. The source code is published for reference only; redistribution or distribution of modified versions is not permitted without permission.
