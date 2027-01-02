# Library and Asset Manager

Import folders, find media by its original prompt and move a selection between projects. Try the [Morning River](morning-river.md) example for a practice library.

Right-click a thumbnail or name in Grid, List or Manage assets. **Reveal in Finder** selects the file or opens its original folder if the file is missing. Windows uses **Show in Explorer**.

To move a group to Trash, select the assets and right-click any selected item. **Delete (N)** shows how many will move. Right-clicking outside the selection targets just that item. **Reveal in Finder** always uses the item you clicked. If some files have no recoverable copy, the app asks once before removing those records. Cancel to keep the entire selection. In-use items remain protected.

## Bring files into the project

1. Open **Library → This project** and check the name.
2. Drop media on the list or a destination bin. For large batches use the file chooser to search and review the set.
3. Enable **Keep folder structure** to retain nested bins. If interrupted, choose **Retry remaining** in the same project.
4. To browse an SSD first, choose **External folders → Link external folder**. Select the files and use **Copy to project** for the ones to edit. Rescan after changes or relink the folder after a move. Connect linked drives before making a full archive.

## Select and exchange

| Task | Action |
| --- | --- |
| Select a range | Click the first item and Shift-click the last. |
| Add or remove a single item | Hold ⌘ or Ctrl while clicking. |
| Select an area | Drag from empty space toward the edge to scroll. |
| Choose all results | Focus the list and press ⌘A or Ctrl+A. |
| Preview | Double-click or press Space. |
| Save a selection | Add it to a collection. |

Open **Manage assets** or **More actions → Exchange**. Check source, destination bin, file conflicts, protected media and duplicate counts. Review the direction before confirming.

## Which operation to use

- **Copy** across projects can share the source bytes. Each project keeps its own bin and name. Use Copy and Paste here within the project for an independent file.
- **Move** removes the source entry after destination checks. Use Copy for a take that is still in use. Check **Trash → Recent removals** if you need to restore the original.
- **Export to folder** can include prompt and tag JSON. Keep each file next to its sidecar when bringing it back. To edit the film on another machine, use [Export Package](projects.md).
- **Unused here** concerns this project. Check other uses before deleting. Review protected items and the destination before confirming permanent deletion.

## Ask the Agent

Try `copy unused images prompt:moon from:"Film A" new-only to "Film B/Reference/Night"` using existing project and bin names. Check the resulting list and the direction before approving.
