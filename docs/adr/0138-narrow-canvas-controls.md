# 0138. Drop the minimap where the canvas is too narrow for it

- Status: Accepted (agent)
- Date: 2026-12-23

## Context

The editor rail (F-719, ADR 0131) takes width from the canvas. With the left column and the details open, the canvas in Split view is 387.5 px wide in a 1440 px window and 195.5 px wide in a 1024 px window. In Graph view at 1024 px it is 392 px wide.

The canvas toolbar (bottom left) ends 230 px from the canvas's left edge, and the minimap (bottom right) starts 167 px from its right edge. Under about 397 px they overlap, and the minimap covers the end of the toolbar. Under 230 px the toolbar's last button is cut off. Under about 290 px the React Flow attribution covers part of that button.

ADR 0111 (decision 6) keeps the toolbar and minimap in Split view, and rejected hiding them because that removes controls nobody asked to lose.

## Decision

The toolbar's buttons come first. By the canvas's own width, whatever the view or window (a CSS container query on React Flow's root):

- **420 px or less:** no minimap.
- **300 px or less:** the React Flow attribution moves to the top right of the canvas, in Graph view under the view switch that floats there. It stays visible (ADR 0103).
- **235 px or less:** the zoom percentage isn't shown. Screen readers still get it.

This amends ADR 0111, decision 6: the toolbar always stays in Split view, and the minimap stays where the canvas has room for it. Spec UX-26 says so.

## Consequences

- In Split view with both side columns open, a 1440 px window has no minimap; collapsing a column brings it back. Pan, zoom and Fit view work as before.
- Tests at 1440, 1200 and 1024 px check that every toolbar button is inside the canvas and that nothing covers it (F-719, UX-26).
- Left as it is: with the left column dragged to its widest (480 px) in a 1024 px window, the canvas is 176 px wide. The toolbar is then cut off by 10 px and the view switch by about 70 px, until the column is made narrower.

## Alternatives

- **Keep the minimap and let it cover the toolbar:** the covered control can't be used, while the minimap has Fit view and the wheel as substitutes.
- **Stack the minimap above the toolbar:** on a canvas this narrow it would cover the graph itself.
- **A smaller minimap:** at 387.5 px there are 157 px left beside the toolbar, and at 195.5 px there is no room at any size.
- **Wrap the toolbar onto two lines:** it covers more of the graph, and changes the toolbar at every width near the limit.
