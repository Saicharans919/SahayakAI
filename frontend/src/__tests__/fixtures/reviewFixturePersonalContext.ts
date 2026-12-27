import {fireEvent,screen} from "@testing-library/react";
/** A deliberate current founder review in a synthetic authenticated app; never a backend default. */
export function reviewFixturePersonalContext(){
  if(!screen.queryByTestId("personal-context-state"))fireEvent.click(screen.getByTestId("personal-context-open"));
  fireEvent.change(screen.getByTestId("personal-context-state"),{target:{value:"Andhra Pradesh"}});
  fireEvent.change(screen.getByTestId("personal-context-hours"),{target:{value:"3"}});
  fireEvent.click(screen.getByTestId("personal-context-confirm"));
}
