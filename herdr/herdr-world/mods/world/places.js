// The buildings, by World's name for each: a file of its own for every one.
import { Apartments } from "./apartments.js";
import { Center } from "./center.js";
import { Library } from "./library.js";
import { Observatory } from "./observatory.js";
import { Office } from "./office.js";
import { Post } from "./post.js";
import { Shipyard } from "./shipyard.js";
import { Town } from "./town.js";
import { University } from "./university.js";
import { Warehouse } from "./warehouse.js";

export const BUILDINGS = {
  town: Town,
  office: Office,
  post: Post,
  warehouse: Warehouse,
  shipyard: Shipyard,
  library: Library,
  university: University,
  observatory: Observatory,
  apartments: Apartments,
  center: Center,
};
