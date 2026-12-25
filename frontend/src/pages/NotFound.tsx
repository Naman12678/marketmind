import { Link } from "react-router-dom";
import { useTitle } from "../lib/hooks";

export default function NotFound() {
  useTitle("Page not found");
  return (
    <div className="boot">
      <h1 className="pagetitle">This page does not exist</h1>
      <p><Link to="/">Go to the home page</Link></p>
    </div>
  );
}
