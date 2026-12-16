import "@testing-library/jest-dom";
import { configure } from "@testing-library/react";

// Waiting for text defaults to 1 s, which a busy PC can miss.
configure({ asyncUtilTimeout: 5_000 });
