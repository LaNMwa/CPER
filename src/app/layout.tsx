import type { Metadata } from 'next';
import './globals.css';
import { getCatalogBundle } from '@/features/catalog/server-data';
import { CperProvider } from '@/features/progress/CperProvider';
import { AppShell } from '@/components/AppShell';

export const metadata: Metadata = {
  title: 'CPER — CPE Practice & Review | 大學程式能力檢定練習工作區',
  description:
    '公開、非商業的 CPE 練習平台，整合 2010–2026 完整 64 場歷屆考題、官方 CPE56 選集、瀏覽器 WASM C++17 編譯與 UVa 評測紀錄管理。',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const catalog = getCatalogBundle();

  return (
    <html lang="zh-Hant" suppressHydrationWarning>
      <body>
        <CperProvider problems={catalog.problems}>
          <AppShell>{children}</AppShell>
        </CperProvider>
      </body>
    </html>
  );
}
