/** Group and tag editors stay closed in this pass. The menus that open them are the old ones. */
export function GroupsEditorDialog(_props: {
  projectId?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  return null;
}

export function TagsEditorDialog(_props: {
  projectId?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onTagCreated?: (id: string) => void;
}) {
  return null;
}
