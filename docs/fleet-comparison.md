# Fleet dispatch design prompt

Use the brief below as-is with your coding agent for the direct HTML workflow.
To use the duka workflow, prefix the same brief with `/duka`.

```text
Design a 1200 × 720 desktop morning dispatch screen for Yardline, a fictional
regional delivery fleet. At 06:42, a dispatcher at the North Dock depot needs
to decide which vehicle to hold, which driver to assign and which routes can
leave. Make the next useful action clear at a glance while keeping the route
board easy to scan.

Use these fleet totals: 32 vehicles, 24 on the road, 6 available, 2 held.
Show these six routes, in departure order, with vehicle, driver and status:

06:45  R-204  Harbor Loop   VN-12  Nina Park    On route
06:50  R-218  East Market   VN-08  Unassigned   Needs driver
07:05  R-231  Airport       VN-17  Omar Diaz    On route
07:10  R-242  South Ridge   VN-04  Elise Wong   On route
07:20  R-256  Riverside     VN-09  Jo Bell      Held
07:35  R-263  North Point   VN-22  Kai Chen     Held

Feature these two decisions: VN-09 has a brake warning and needs a replacement
before the 07:20 Riverside departure. R-218 needs a driver before 06:50.
Show the actions “Find replacement” and “Assign driver”. Give the dispatcher a
single-depot view and identify the data as fictional. Design one complete
screen with readable, aligned times and meaningful text labels for statuses.
```

The screenshots are two illustrative takes by the same author on the same brief
and fictional dataset. The direct HTML version was rendered in a browser. The
duka version was built as an editable screen and rendered by the duka engine.
