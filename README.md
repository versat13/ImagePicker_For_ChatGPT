# Image Picker for ChatGPT

<img src="extension/icons/128.png" width="64" alt="">

ChatGPTの会話に出てきた画像を、ターン（質問と回答の1往復）ごとに選んで、ZIPファイルにまとめて保存するChrome拡張機能です。
ディープリサーチの参考画像、画像生成で作った画像、コード実行で作られた画像ファイルを、1枚ずつ保存する手間を省きます。

> OpenAIとは関係のない非公式ツールです。ChatGPTはOpenAIの商標です。

[English](#english)

## 主な機能

- **会話をターンで一覧**：送信時刻と質問文でターンを一覧表示。クリックしたターンの画像を読み込みます
- **画面外のターンにも対応**：ChatGPTがまだ読み込んでいない古いターンは、クリックしたときだけ会話をさかのぼって取得し、取得後は元の表示位置に戻します
- **いろいろな形の画像**：画像生成の結果（シリーズの全枚数）、ディープリサーチや画像検索の写真・図（カルーセルも最後まで）、コード実行などで作られた画像ファイル、リンクのサムネイル、自分が添付した画像。高解像度版があれば優先して保存します
- **選んで整理して保存**：種類（生成・Web画像・リンク・添付）やキーワードで絞り込み、Shift+クリックで範囲選択、拡大プレビュー
- **わかりやすいZIP**：種類別（またはターン別）のフォルダに分け、ファイル名には回答の見出し・質問文・元のファイル名を使います。画像と見出し・出典リンクの対応表（`_index.md`）も同梱します
- **日本語・英語**：ブラウザの言語で自動で切り替わります

## インストール

### Chrome ウェブストアから

（公開後にリンクを掲載します）

### このリポジトリから（開発版）

1. このリポジトリをダウンロード（Code → Download ZIP）して展開します
2. Chromeで `chrome://extensions` を開き、右上の「デベロッパーモード」をオンにします
3. 「パッケージ化されていない拡張機能を読み込む」で `extension` フォルダを選びます

## 使い方

1. ChatGPTで会話を開きます
2. 右下の「画像DL」ボタン、ツールバーのアイコン、または `Alt+Shift+I` でパネルを開きます
3. ターンをクリック（または「全ターン取得」）して画像を読み込みます
4. 保存したい画像にチェックを付けて「ZIP」を押します

画像を読み取るため、拡張機能がChatGPTの画面を自動でスクロールし、カルーセルの送りボタンやファイルのプレビューなどを押します。取得中にChatGPTの画面が動くのはこのためです。メッセージの送信や会話の変更は行いません。

詳しい使い方は [extension/README.txt](extension/README.txt) を参照してください。

## プライバシー

読み取った会話の内容や画像を、開発者を含む外部に送信することはありません。処理はすべてブラウザの中で行い、保存するのは表示設定だけです。詳しくは [プライバシーポリシー](PRIVACY.md) を参照してください。

## 不具合の報告・要望

[Issues](https://github.com/versat13/ImagePicker_For_ChatGPT/issues) からお寄せください。ChatGPTの画面仕様が変わると、一時的に正しく動作しなくなることがあります。

---

## English

A Chrome extension that lets you pick images from your ChatGPT conversations turn by turn and save them as a ZIP file — deep research reference images, generated images, and image files created by code.

> Unofficial tool, not affiliated with or endorsed by OpenAI. ChatGPT is a trademark of OpenAI.

### Features

- **Browse by turn**: every turn is listed with its send time and your question. Click a turn to load its images.
- **Off-screen turns**: older turns ChatGPT hasn't loaded yet are fetched only when you click them, and ChatGPT is returned to where you were.
- **Many kinds of images**: image generation results (every image in a series), deep research and image search photos (including carousels), image files created by code, link thumbnails, and images you attached. Higher-resolution versions are used when available.
- **Select and organize**: filter by type (Generated, Web, Links, Attached) or keyword, Shift+click to select a range, and preview images.
- **Organized ZIP**: folders by type (or by turn), file names from headings, questions or original file names, plus an index file (`_index.md`) mapping each image to its heading and source link.
- **English and Japanese**: follows your browser language.

### Install (development version)

1. Download this repository (Code → Download ZIP) and extract it.
2. Open `chrome://extensions` and turn on Developer mode.
3. Click "Load unpacked" and select the `extension` folder.

### Usage

Open a ChatGPT conversation, open the panel with the "Image DL" button, the toolbar icon or `Alt+Shift+I`, click a turn (or "Load all turns"), check the images you want and click "ZIP".

To read images, the extension scrolls the ChatGPT page and clicks its carousel buttons and file previews. It never sends messages or changes conversations.

### Privacy

Conversation content and images are never sent anywhere, including to the developer. See the [privacy policy](PRIVACY.md).

### Issues

Please report problems on [Issues](https://github.com/versat13/ImagePicker_For_ChatGPT/issues).
