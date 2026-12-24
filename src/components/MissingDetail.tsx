export default function MissingDetail({ name, back }: { name: string; back: () => void }) {
  return (
    <div role="status" className="p-5 text-sm text-text-sec bg-white border border-border rounded-lg">
      找不到此{name}，請確認網址或查看最新列表。
      <button className="ml-3 text-accent font-semibold" onClick={back}>返回列表</button>
    </div>
  );
}
