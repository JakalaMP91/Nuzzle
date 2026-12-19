import { ChevronDown } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

export function Shelf({
  title,
  count,
  children,
  open,
  onOpenChange,
}: {
  title: string;
  count: number;
  children: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  return (
    <Collapsible className="shelf" open={open} onOpenChange={onOpenChange}>
      <CollapsibleTrigger className="shelf-trigger">
        <span>{title}</span>
        <span className="shelf-meta">{count}</span>
        <ChevronDown className="shelf-chevron" />
      </CollapsibleTrigger>
      <CollapsibleContent className="shelf-content">{children}</CollapsibleContent>
    </Collapsible>
  );
}
