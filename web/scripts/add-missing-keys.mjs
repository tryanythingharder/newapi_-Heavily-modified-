/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import fs from 'node:fs/promises'
import path from 'node:path'

const LOCALES_DIR = path.resolve('src/i18n/locales')

function stableStringify(obj) {
  return JSON.stringify(obj, null, 2) + '\n'
}

const newKeys = {
  en: {
    'Creative Services': 'Creative Services',
    'Object storage': 'Object storage',
    'Creative service is not deployed. Storage settings are unavailable.': 'Creative service is not deployed. Storage settings are unavailable.',
    'Once enabled, users on this site need no storage configuration of their own.': 'Once enabled, users on this site need no storage configuration of their own.',
    'Select one active storage type. Save changes before measuring capacity.': 'Select one active storage type. Save changes before measuring capacity.',
    'Storage type': 'Storage type',
    'Storage name': 'Storage name',
    'Storage endpoint': 'Storage endpoint',
    'Region': 'Region',
    'Bucket': 'Bucket',
    'Access Key ID': 'Access Key ID',
    'Secret Access Key': 'Secret Access Key',
    'Leave blank to keep the saved secret': 'Leave blank to keep the saved secret',
    'Public access URL': 'Public access URL',
    'Path prefix': 'Path prefix',
    'Remote directory': 'Remote directory',
    'Allow users to configure their own storage': 'Allow users to configure their own storage',
    'Allow users to use global storage': 'Allow users to use global storage',
    'Auto-sync all assets to cloud storage': 'Auto-sync all assets to cloud storage',
    'Scheduled capacity check': 'Scheduled capacity check',
    'Capacity check schedule (Cron)': 'Capacity check schedule (Cron)',
    'Capacity limit (bytes)': 'Capacity limit (bytes)',
    'Checking capacity...': 'Checking capacity...',
    'Check capacity': 'Check capacity',
    'Used capacity: {{bytes}} bytes': 'Used capacity: {{bytes}} bytes',
    'Capacity limit reached': 'Capacity limit reached',
    'Save changes before measuring capacity.': 'Save changes before measuring capacity.',
    'Storage settings saved': 'Storage settings saved',
  },
  zh: {
    'Creative Services': '创作服务', 'Object storage': '对象存储',
    'Creative service is not deployed. Storage settings are unavailable.': '创作服务尚未部署，无法配置存储。',
    'Once enabled, users on this site need no storage configuration of their own.': '开启后，本站用户无需自行配置存储即可使用参考素材。',
    'Select one active storage type. Save changes before measuring capacity.': '选择一种启用的存储类型；统计容量前请先保存。',
    'Storage type': '存储类型', 'Storage name': '存储名称', 'Storage endpoint': '存储地址',
    'Region': '区域', 'Bucket': '存储桶', 'Access Key ID': '访问密钥 ID', 'Secret Access Key': '访问密钥',
    'Leave blank to keep the saved secret': '留空以沿用已保存的密钥', 'Public access URL': '公开访问地址',
    'Path prefix': '路径前缀', 'Remote directory': '远程目录',
    'Allow users to configure their own storage': '允许用户配置自己的存储',
    'Allow users to use global storage': '允许用户使用全局存储',
    'Auto-sync all assets to cloud storage': '自动同步全部素材到云存储',
    'Scheduled capacity check': '定时统计容量', 'Capacity check schedule (Cron)': '容量统计计划（Cron）',
    'Capacity limit (bytes)': '容量上限（字节）', 'Checking capacity...': '正在统计容量…',
    'Check capacity': '统计容量', 'Used capacity: {{bytes}} bytes': '已用容量：{{bytes}} 字节',
    'Capacity limit reached': '已达到容量上限', 'Save changes before measuring capacity.': '统计容量前请先保存修改。',
    'Storage settings saved': '存储设置已保存',
  },
  'zh-TW': {
    'Creative Services': '創作服務', 'Object storage': '物件儲存',
    'Creative service is not deployed. Storage settings are unavailable.': '創作服務尚未部署，無法設定儲存。',
    'Once enabled, users on this site need no storage configuration of their own.': '啟用後，本站使用者無需自行設定儲存空間即可使用參考素材。',
    'Select one active storage type. Save changes before measuring capacity.': '選擇一種啟用的儲存類型；統計容量前請先儲存。',
    'Storage type': '儲存類型', 'Storage name': '儲存名稱', 'Storage endpoint': '儲存端點',
    'Region': '區域', 'Bucket': '儲存貯體', 'Access Key ID': '存取金鑰 ID', 'Secret Access Key': '存取密鑰',
    'Leave blank to keep the saved secret': '留空以沿用已儲存的密鑰', 'Public access URL': '公開存取網址',
    'Path prefix': '路徑前綴', 'Remote directory': '遠端目錄',
    'Allow users to configure their own storage': '允許使用者設定自己的儲存空間',
    'Allow users to use global storage': '允許使用者使用全域儲存空間',
    'Auto-sync all assets to cloud storage': '自動同步所有素材至雲端儲存',
    'Scheduled capacity check': '定期統計容量', 'Capacity check schedule (Cron)': '容量統計排程（Cron）',
    'Capacity limit (bytes)': '容量上限（位元組）', 'Checking capacity...': '正在統計容量…',
    'Check capacity': '統計容量', 'Used capacity: {{bytes}} bytes': '已用容量：{{bytes}} 位元組',
    'Capacity limit reached': '已達容量上限', 'Save changes before measuring capacity.': '統計容量前請先儲存變更。',
    'Storage settings saved': '儲存設定已儲存',
  },
  fr: {
    'Creative Services': 'Services de création', 'Object storage': 'Stockage d’objets',
    'Creative service is not deployed. Storage settings are unavailable.': 'Le service de création n’est pas déployé. Les paramètres de stockage sont indisponibles.',
    'Once enabled, users on this site need no storage configuration of their own.': 'Une fois activé, les utilisateurs du site n’ont pas besoin de configurer leur propre stockage.',
    'Select one active storage type. Save changes before measuring capacity.': 'Choisissez un seul type de stockage actif. Enregistrez avant de mesurer la capacité.',
    'Storage type': 'Type de stockage', 'Storage name': 'Nom du stockage', 'Storage endpoint': 'Point de terminaison',
    'Region': 'Région', 'Bucket': 'Compartiment', 'Access Key ID': 'ID de clé d’accès', 'Secret Access Key': 'Clé d’accès secrète',
    'Leave blank to keep the saved secret': 'Laisser vide pour conserver le secret enregistré', 'Public access URL': 'URL d’accès public',
    'Path prefix': 'Préfixe du chemin', 'Remote directory': 'Dossier distant',
    'Allow users to configure their own storage': 'Autoriser les utilisateurs à configurer leur stockage',
    'Allow users to use global storage': 'Autoriser les utilisateurs à utiliser le stockage global',
    'Auto-sync all assets to cloud storage': 'Synchroniser automatiquement tous les fichiers vers le cloud',
    'Scheduled capacity check': 'Contrôle périodique de capacité', 'Capacity check schedule (Cron)': 'Planification du contrôle (Cron)',
    'Capacity limit (bytes)': 'Limite de capacité (octets)', 'Checking capacity...': 'Mesure en cours…',
    'Check capacity': 'Mesurer la capacité', 'Used capacity: {{bytes}} bytes': 'Capacité utilisée : {{bytes}} octets',
    'Capacity limit reached': 'Limite de capacité atteinte', 'Save changes before measuring capacity.': 'Enregistrez avant de mesurer la capacité.',
    'Storage settings saved': 'Paramètres de stockage enregistrés',
  },
  ja: {
    'Creative Services': '制作サービス', 'Object storage': 'オブジェクトストレージ',
    'Creative service is not deployed. Storage settings are unavailable.': '制作サービスがデプロイされていないため、ストレージを設定できません。',
    'Once enabled, users on this site need no storage configuration of their own.': '有効にすると、本サイトのユーザーは自身でストレージを設定せずに利用できます。',
    'Select one active storage type. Save changes before measuring capacity.': '有効なストレージの種類を一つ選んでください。容量の測定前に保存してください。',
    'Storage type': 'ストレージの種類', 'Storage name': 'ストレージ名', 'Storage endpoint': 'エンドポイント',
    'Region': 'リージョン', 'Bucket': 'バケット', 'Access Key ID': 'アクセスキー ID', 'Secret Access Key': 'シークレットアクセスキー',
    'Leave blank to keep the saved secret': '空欄の場合は保存済みの秘密情報を維持', 'Public access URL': '公開アクセス URL',
    'Path prefix': 'パスのプレフィックス', 'Remote directory': 'リモートディレクトリ',
    'Allow users to configure their own storage': 'ユーザーによる個別ストレージ設定を許可',
    'Allow users to use global storage': 'ユーザーによる共通ストレージの利用を許可',
    'Auto-sync all assets to cloud storage': 'すべての素材をクラウドストレージに自動同期',
    'Scheduled capacity check': '定期的な容量確認', 'Capacity check schedule (Cron)': '容量確認のスケジュール（Cron）',
    'Capacity limit (bytes)': '容量上限（バイト）', 'Checking capacity...': '容量を確認中…',
    'Check capacity': '容量を確認', 'Used capacity: {{bytes}} bytes': '使用容量：{{bytes}} バイト',
    'Capacity limit reached': '容量上限に達しました', 'Save changes before measuring capacity.': '容量の確認前に変更を保存してください。',
    'Storage settings saved': 'ストレージ設定を保存しました',
  },
  ru: {
    'Creative Services': 'Сервисы творчества', 'Object storage': 'Объектное хранилище',
    'Creative service is not deployed. Storage settings are unavailable.': 'Сервис творчества не развёрнут. Настройки хранилища недоступны.',
    'Once enabled, users on this site need no storage configuration of their own.': 'После включения пользователям сайта не нужно настраивать собственное хранилище.',
    'Select one active storage type. Save changes before measuring capacity.': 'Выберите один активный тип хранилища. Сохраните изменения перед проверкой объёма.',
    'Storage type': 'Тип хранилища', 'Storage name': 'Название хранилища', 'Storage endpoint': 'Адрес хранилища',
    'Region': 'Регион', 'Bucket': 'Бакет', 'Access Key ID': 'ID ключа доступа', 'Secret Access Key': 'Секретный ключ доступа',
    'Leave blank to keep the saved secret': 'Оставьте пустым, чтобы сохранить текущий секрет', 'Public access URL': 'URL публичного доступа',
    'Path prefix': 'Префикс пути', 'Remote directory': 'Удалённый каталог',
    'Allow users to configure their own storage': 'Разрешить пользователям настраивать своё хранилище',
    'Allow users to use global storage': 'Разрешить пользователям общее хранилище',
    'Auto-sync all assets to cloud storage': 'Автоматически синхронизировать все материалы с облаком',
    'Scheduled capacity check': 'Периодическая проверка объёма', 'Capacity check schedule (Cron)': 'Расписание проверки (Cron)',
    'Capacity limit (bytes)': 'Лимит объёма (байты)', 'Checking capacity...': 'Проверка объёма…',
    'Check capacity': 'Проверить объём', 'Used capacity: {{bytes}} bytes': 'Использовано: {{bytes}} байт',
    'Capacity limit reached': 'Лимит объёма достигнут', 'Save changes before measuring capacity.': 'Сохраните изменения перед проверкой объёма.',
    'Storage settings saved': 'Настройки хранилища сохранены',
  },
  vi: {
    'Creative Services': 'Dịch vụ sáng tạo', 'Object storage': 'Lưu trữ đối tượng',
    'Creative service is not deployed. Storage settings are unavailable.': 'Dịch vụ sáng tạo chưa được triển khai. Không thể thiết lập lưu trữ.',
    'Once enabled, users on this site need no storage configuration of their own.': 'Sau khi bật, người dùng trên site không cần tự cấu hình lưu trữ.',
    'Select one active storage type. Save changes before measuring capacity.': 'Chọn một loại lưu trữ đang hoạt động. Lưu thay đổi trước khi đo dung lượng.',
    'Storage type': 'Loại lưu trữ', 'Storage name': 'Tên lưu trữ', 'Storage endpoint': 'Địa chỉ lưu trữ',
    'Region': 'Khu vực', 'Bucket': 'Bucket', 'Access Key ID': 'ID khóa truy cập', 'Secret Access Key': 'Khóa truy cập bí mật',
    'Leave blank to keep the saved secret': 'Để trống để giữ bí mật đã lưu', 'Public access URL': 'URL truy cập công khai',
    'Path prefix': 'Tiền tố đường dẫn', 'Remote directory': 'Thư mục từ xa',
    'Allow users to configure their own storage': 'Cho phép người dùng cấu hình lưu trữ riêng',
    'Allow users to use global storage': 'Cho phép người dùng sử dụng lưu trữ chung',
    'Auto-sync all assets to cloud storage': 'Tự động đồng bộ mọi tài nguyên lên đám mây',
    'Scheduled capacity check': 'Kiểm tra dung lượng định kỳ', 'Capacity check schedule (Cron)': 'Lịch kiểm tra dung lượng (Cron)',
    'Capacity limit (bytes)': 'Giới hạn dung lượng (byte)', 'Checking capacity...': 'Đang kiểm tra dung lượng…',
    'Check capacity': 'Kiểm tra dung lượng', 'Used capacity: {{bytes}} bytes': 'Đã dùng: {{bytes}} byte',
    'Capacity limit reached': 'Đã đạt giới hạn dung lượng', 'Save changes before measuring capacity.': 'Lưu thay đổi trước khi kiểm tra dung lượng.',
    'Storage settings saved': 'Đã lưu thiết lập lưu trữ',
  },
}

async function main() {
  let totalAdded = 0

  for (const [locale, trans] of Object.entries(newKeys)) {
    const filePath = path.join(LOCALES_DIR, `${locale}.json`)
    const json = JSON.parse(await fs.readFile(filePath, 'utf8'))

    let count = 0
    for (const [key, value] of Object.entries(trans)) {
      if (!Object.prototype.hasOwnProperty.call(json.translation, key)) {
        json.translation[key] = value
        count++
      } else if (json.translation[key] !== value) {
        json.translation[key] = value
        count++
      }
    }

    if (count > 0) {
      json.translation = Object.fromEntries(
        Object.entries(json.translation).sort(([a], [b]) => a.localeCompare(b))
      )
      await fs.writeFile(filePath, stableStringify(json), 'utf8')
    }

    console.log(`${locale}: ${count} translations applied`)
    totalAdded += count
  }

  console.log(`\nTotal: ${totalAdded} translations applied`)
}

main().catch((err) => { console.error(err); process.exitCode = 1 })
