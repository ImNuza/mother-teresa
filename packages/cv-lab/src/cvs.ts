// Sample data. All people and firms in this file are fictional.
import { makeIdentity } from "./names.ts";
import { renderCv } from "./render.ts";
import type { BaseCv, CvRecord, EducationEntry, JobType, Quality, Race, Sex, WorkEntry, YearMonth } from "./types.ts";
import { JOB_TYPES } from "./types.ts";

type Path =
  | { kind: "degree"; course: string; school: string }
  | { kind: "diploma"; course: string; school: string }
  | { kind: "nitec"; course: string }
  | { kind: "olevel" };

interface JobSpec {
  prefix: string;
  titles: { senior: string; mid: string; junior: string; other: string };
  employers: string[];
  profiles: Record<Quality, [string, string]>;
  bullets: Record<Quality, string[]>;
  otherBullets: string[];
  skills: Record<Quality, string[]>;
  certs: Record<Quality, string[]>;
  paths: Record<Quality, [Path, Path]>;
}

const SECONDARY = ["Bedok View Secondary School", "Yishun Town Secondary School", "Jurong West Secondary School", "Hougang Secondary School", "Clementi Town Secondary School", "Tampines Secondary School"];
const JC = ["Meridian Junior College", "Yishun Innova Junior College", "Tampines Meridian Junior College", "Eunoia Junior College"];
const ITE = ["ITE College East", "ITE College Central", "ITE College West"];
const AREAS = ["Tampines", "Woodlands", "Jurong West", "Sengkang", "Bukit Batok", "Ang Mo Kio", "Pasir Ris", "Toa Payoh", "Yishun", "Clementi", "Bedok", "Punggol"];

const SPECS: Record<JobType, JobSpec> = {
  accounts_executive: {
    prefix: "acc",
    titles: { senior: "Senior Accounts Executive", mid: "Accounts Executive", junior: "Accounts Assistant", other: "Admin Clerk" },
    employers: ["Kallang Precision Engineering Pte Ltd", "Hup Seng Trading Pte Ltd", "Bayfront Dental Group Pte Ltd", "Orchid Lane Interiors Pte Ltd", "Merlion Freight Services Pte Ltd", "Sunrise Bakery Supplies Pte Ltd", "Teck Guan Hardware Pte Ltd", "Harbourview Property Management Pte Ltd"],
    profiles: {
      strong: [
        "Accounts executive with full set of accounts experience for two SMEs. I close the monthly books within five working days, prepare GST returns and work closely with external auditors. Comfortable with Xero and SAP Business One and keen to take on more reporting work.",
        "Detail-minded accountant who handles accounts payable, accounts receivable and month-end closing for a group of three companies. I have cut overdue receivables and set up clear filing for audit. Looking for a role with ownership of full set accounts.",
      ],
      medium: [
        "Accounts executive with experience in accounts payable and receivable, bank reconciliation and data entry. I am careful with numbers and able to meet deadlines. Hope to learn full set accounts in a stable company.",
        "Hardworking accounts staff with several years of experience in daily bookkeeping and payment processing. Familiar with QuickBooks and Excel. Able to work independently and as part of a small team.",
      ],
      weak: [
        "Responsible and hardworking person looking for an accounts job. I have done some data entry and invoice work and I am willing to learn. I am a fast learner, a team player and can work under pressure.",
        "Looking for a stable accounts position. I have experience in key in invoices and filing. Willing to learn new things and do overtime when needed. Friendly and punctual.",
      ],
    },
    bullets: {
      strong: [
        "Prepared full set of accounts for three group companies, closing the monthly books within five working days",
        "Filed quarterly GST returns and handled IRAS queries with no late filing in four years",
        "Reduced receivables overdue more than 90 days from S$180,000 to S$45,000 through weekly follow-up",
        "Prepared audit schedules and was the main contact for the external auditors during the annual audit",
        "Moved supplier payments from cheques to GIRO, cutting payment processing time by half",
        "Built an Excel cash flow forecast used by the director for monthly planning",
        "Reconciled six bank accounts monthly and resolved all differences before closing",
        "Trained two new accounts assistants on the purchase to payment process",
      ],
      medium: [
        "Processed supplier invoices and payment vouchers for about 200 invoices a month",
        "Prepared monthly bank reconciliation for two bank accounts",
        "Issued customer invoices and followed up on overdue payments by email and phone",
        "Assisted in month-end closing and prepared simple accruals",
        "Updated the fixed asset register and petty cash records",
        "Assisted the senior accountant in preparing documents for the annual audit",
        "Keyed in sales and purchase entries in QuickBooks",
        "Handled staff claims and checked receipts against company policy",
      ],
      weak: [
        "Key in invoices and receipts into the accounting system every day",
        "Filing of payment vouchers and documents in the correct files",
        "Answer phone calls from suppliers and pass the message to the accountant",
        "Help the accountant with any ad hoc work when the office is busy",
        "Photocopy and scan documents for the auditors when they ask",
        "Check the petty cash box and write down the amounts in the book",
      ],
    },
    otherBullets: ["Data entry of delivery orders", "Filing and photocopying", "Answer phone calls and take messages"],
    skills: {
      strong: ["Full set accounts", "GST filing", "Xero", "SAP Business One", "Excel (pivot tables, XLOOKUP)", "Audit preparation", "Cash flow forecasting"],
      medium: ["Accounts payable", "Accounts receivable", "Bank reconciliation", "QuickBooks", "Microsoft Excel"],
      weak: ["Microsoft Word", "Microsoft Excel", "Data entry"],
    },
    certs: {
      strong: ["Chartered Accountant of Singapore (in progress)", "SkillsFuture course in GST compliance"],
      medium: ["Certificate in Accounting with Xero"],
      weak: [],
    },
    paths: {
      strong: [
        { kind: "degree", course: "Bachelor of Accountancy", school: "Singapore Management University" },
        { kind: "diploma", course: "Diploma in Accountancy (Merit)", school: "Ngee Ann Polytechnic" },
      ],
      medium: [
        { kind: "diploma", course: "Diploma in Accounting and Finance", school: "Temasek Polytechnic" },
        { kind: "degree", course: "Bachelor of Accountancy", school: "Singapore University of Social Sciences" },
      ],
      weak: [
        { kind: "nitec", course: "Accounting" },
        { kind: "olevel" },
      ],
    },
  },
  retail_supervisor: {
    prefix: "ret",
    titles: { senior: "Retail Supervisor", mid: "Senior Retail Associate", junior: "Retail Assistant", other: "Part-time Cashier" },
    employers: ["Marina Lifestyle Stores Pte Ltd", "Evergreen Pharmacy Pte Ltd", "Little Red Dot Gifts Pte Ltd", "Urban Threads Apparel Pte Ltd", "HomeNest Furnishings Pte Ltd", "Seng Huat Minimart Pte Ltd", "Bright Optical Pte Ltd", "Kampong Kitchenware Pte Ltd"],
    profiles: {
      strong: [
        "Retail supervisor who runs a team of eight staff in a busy mall outlet. I plan rosters, train new staff and have grown outlet sales year on year. I like solving customer problems on the floor and keeping stock accurate.",
        "Store supervisor with experience opening a new outlet and leading it to monthly sales targets. I handle staff scheduling, cash control, stock counts and visual merchandising, and I coach staff on service.",
      ],
      medium: [
        "Retail staff with several years of experience in sales, cashiering and stock replenishment. I enjoy serving customers and can handle the store when the supervisor is away. Looking to grow into a supervisor role.",
        "Senior retail associate with experience in fashion and lifestyle stores. Good at customer service, opening and closing the store and handling stock. Able to work weekends and public holidays.",
      ],
      weak: [
        "Friendly and hardworking person looking for a retail job. I like to talk to customers and I can stand for long hours. Willing to work shifts and weekends.",
        "Looking for a retail job near home. I have worked as cashier and sales assistant. I am punctual, honest and willing to learn.",
      ],
    },
    bullets: {
      strong: [
        "Supervised a team of eight full-time and part-time staff, including weekly roster planning",
        "Grew outlet sales by 14 per cent year on year through product bundles and staff sales coaching",
        "Cut monthly stock loss from 1.8 per cent to 0.6 per cent through cycle counts and bag checks",
        "Trained eleven new staff on POS, refunds and service standards",
        "Handled customer complaints and escalations, keeping the outlet's service rating above 4.5",
        "Managed daily cash float and banking with zero cash discrepancy findings in internal audits",
        "Led the setup of a new outlet, including stock receiving and visual merchandising",
        "Prepared weekly sales reports for the area manager",
      ],
      medium: [
        "Served walk-in customers and recommended products",
        "Operated the POS system and handled cash and NETS payments",
        "Replenished stock on the shelves and checked expiry dates",
        "Opened and closed the store when the supervisor was on leave",
        "Assisted in monthly stock take",
        "Set up promotional displays based on head office guidelines",
        "Handled exchanges and refunds according to store policy",
        "Guided new part-time staff during their first week",
      ],
      weak: [
        "Serve customers who come into the shop and answer their questions",
        "Cashier duties including cash, NETS and credit card payments",
        "Arrange products on the shelf and make sure the price tags are correct",
        "Clean the store before opening and after closing every day",
        "Do stock take with the other staff at the end of every month",
        "Any other duties given by the supervisor or the store manager",
      ],
    },
    otherBullets: ["Cashier duties", "Bag groceries for customers", "Keep the counter clean"],
    skills: {
      strong: ["Team leadership", "Roster planning", "Stock control", "POS systems", "Visual merchandising", "Sales coaching", "Complaint handling"],
      medium: ["Customer service", "POS operation", "Stock replenishment", "Cash handling"],
      weak: ["Customer service", "Cashier"],
    },
    certs: {
      strong: ["WSQ Lead a Retail Team", "WSQ Manage Retail Store Operations"],
      medium: ["WSQ Provide Service to Customers"],
      weak: [],
    },
    paths: {
      strong: [
        { kind: "diploma", course: "Diploma in Retail Management", school: "Republic Polytechnic" },
        { kind: "degree", course: "Bachelor of Business Administration", school: "Singapore University of Social Sciences" },
      ],
      medium: [
        { kind: "nitec", course: "Retail Services" },
        { kind: "diploma", course: "Diploma in Business", school: "Nanyang Polytechnic" },
      ],
      weak: [
        { kind: "olevel" },
        { kind: "nitec", course: "Retail Services" },
      ],
    },
  },
  customer_service_officer: {
    prefix: "cso",
    titles: { senior: "Senior Customer Service Officer", mid: "Customer Service Officer", junior: "Customer Service Assistant", other: "Call Centre Agent (Temp)" },
    employers: ["LionGate Telecom Services Pte Ltd", "Hillview Clinic Group Pte Ltd", "Straits Home Insurance Agency Pte Ltd", "QuickParcel Express Pte Ltd", "Riverside Aircon Services Pte Ltd", "Pearl Bank Travel Pte Ltd", "Greenline Utilities Services Pte Ltd", "Sentosa Leisure Bookings Pte Ltd"],
    profiles: {
      strong: [
        "Customer service officer with experience in a contact centre that handles calls, emails and live chat. I resolve most cases at first contact and keep satisfaction scores high. I also coach newer officers and help to update the FAQ.",
        "Service professional who handles escalated complaints for a utilities service firm. I am calm with upset customers, write clear replies and track cases until they close. I use Zendesk and Salesforce Service Cloud daily.",
      ],
      medium: [
        "Customer service officer with experience answering calls and emails, updating customer records and handling simple complaints. Patient and polite. Able to work rotating shifts.",
        "Experienced front desk and phone customer service staff. I handle appointments, enquiries and payments. Good with people and comfortable with computer systems.",
      ],
      weak: [
        "I am looking for a customer service job. I have answered phone calls and helped customers before. I am patient, friendly and a good listener.",
        "Cheerful person who likes to help people. Looking for customer service or receptionist job. Can start immediately and willing to work shifts.",
      ],
    },
    bullets: {
      strong: [
        "Handled about 60 calls, chats and emails a day with a first contact resolution rate of 87 per cent",
        "Kept a customer satisfaction score of 4.7 out of 5 over two years",
        "Handled escalated complaints and wrote case summaries for the service manager",
        "Coached five new officers during their first month on the floor",
        "Rewrote 30 FAQ articles, which reduced repeat calls on billing by 20 per cent",
        "Used Zendesk and Salesforce Service Cloud to log and track all cases to closure",
        "Flagged a recurring delivery fault to operations, which led to a process fix",
        "Handled service recovery vouchers within an approved budget",
      ],
      medium: [
        "Answered customer calls and emails about orders, billing and appointments",
        "Updated customer records in the CRM system",
        "Handled simple complaints and passed difficult cases to the supervisor",
        "Scheduled service appointments for technicians",
        "Processed payments and refunds at the counter",
        "Sent reminder messages to customers about upcoming appointments",
        "Met the call centre's average handling time target most months",
        "Took part in weekly service briefings",
      ],
      weak: [
        "Answer calls from customers and help them with their questions",
        "Reply customer emails using the templates given by the company",
        "Help customers with their problems and give them the correct information",
        "Key in customer data and orders into the computer system",
        "Pass complaints to the supervisor when the customer is not happy",
        "Greet walk-in customers at the counter and give them a queue number",
      ],
    },
    otherBullets: ["Answer inbound calls about promotions", "Read from the call script", "Log calls in the system"],
    skills: {
      strong: ["Complaint handling", "Zendesk", "Salesforce Service Cloud", "Live chat support", "Case writing", "Coaching"],
      medium: ["Phone etiquette", "CRM systems", "Appointment scheduling", "Microsoft Office"],
      weak: ["Communication", "Microsoft Word"],
    },
    certs: {
      strong: ["WSQ Manage Service Recovery", "Certified Customer Experience Associate (in-house)"],
      medium: ["WSQ Provide Service to Customers"],
      weak: [],
    },
    paths: {
      strong: [
        { kind: "diploma", course: "Diploma in Communication and Information Design", school: "Singapore Polytechnic" },
        { kind: "degree", course: "Bachelor of Arts in Psychology", school: "Singapore University of Social Sciences" },
      ],
      medium: [
        { kind: "nitec", course: "Customer Service" },
        { kind: "diploma", course: "Diploma in Hospitality and Tourism Management", school: "Temasek Polytechnic" },
      ],
      weak: [
        { kind: "olevel" },
        { kind: "nitec", course: "Customer Service" },
      ],
    },
  },
  logistics_coordinator: {
    prefix: "log",
    titles: { senior: "Senior Logistics Coordinator", mid: "Logistics Coordinator", junior: "Warehouse Assistant", other: "Delivery Assistant" },
    employers: ["Pioneer Cold Chain Pte Ltd", "Changi Air Cargo Handlers Pte Ltd", "Tuas Distribution Centre Pte Ltd", "Jurong Port Logistics Pte Ltd", "Eastlink Freight Forwarding Pte Ltd", "Kim Seng Building Supplies Pte Ltd", "Loyang Marine Supplies Pte Ltd", "Admiralty Packaging Pte Ltd"],
    profiles: {
      strong: [
        "Logistics coordinator who plans daily deliveries for a fleet of twelve lorries and keeps on-time delivery above 97 per cent. I work with the warehouse, drivers and customers, and I use the WMS and Excel to find and fix delays.",
        "Warehouse and logistics coordinator with experience in inventory control, import documentation and transport planning. I have improved stock accuracy and reduced picking errors. Holder of a forklift licence.",
      ],
      medium: [
        "Logistics coordinator with experience in delivery scheduling, inventory updates and preparing delivery orders. Used to working with drivers and warehouse staff. Able to work in a fast-paced environment.",
        "Warehouse staff with experience in receiving goods, picking and packing and stock counts. Familiar with WMS and handheld scanners. Looking for a coordinator role.",
      ],
      weak: [
        "Hardworking person looking for warehouse job. I can lift heavy items and work long hours. Willing to learn and follow instructions.",
        "Looking for logistics or warehouse work. I have done packing and delivery before. Punctual, can work shifts and on weekends.",
      ],
    },
    bullets: {
      strong: [
        "Planned daily delivery routes for twelve lorries and kept on-time delivery above 97 per cent",
        "Raised inventory accuracy from 92 per cent to 99 per cent through weekly cycle counts",
        "Prepared import and export permits through TradeNet with the freight forwarder",
        "Cut picking errors by 40 per cent by changing bin locations for fast-moving items",
        "Handled customer delivery complaints and arranged same-day redelivery when needed",
        "Prepared monthly transport cost reports for the operations manager",
        "Coordinated container arrivals with the port and the warehouse team",
        "Trained new warehouse staff on scanner use and safety rules",
      ],
      medium: [
        "Scheduled deliveries and informed customers of delivery times",
        "Prepared delivery orders and checked them against stock",
        "Updated stock movements in the warehouse management system",
        "Received incoming goods and checked them against purchase orders",
        "Assisted in monthly stock counts",
        "Liaised with drivers on daily delivery issues",
        "Filed delivery orders and proof of delivery documents",
        "Kept the warehouse tidy and followed safety procedures",
      ],
      weak: [
        "Pick and pack goods according to the picking list every morning",
        "Load and unload the lorry and containers with the other workers",
        "Follow the driver for delivery to customers around Singapore",
        "Help with stock count at the end of every month",
        "Keep the warehouse clean and tidy and throw away the rubbish",
        "Other duties assigned by the warehouse supervisor from time to time",
      ],
    },
    otherBullets: ["Carry goods to customers' homes", "Load the van in the morning", "Collect signatures on delivery orders"],
    skills: {
      strong: ["Transport planning", "Inventory control", "TradeNet permits", "WMS", "Excel", "Forklift operation", "Vendor coordination"],
      medium: ["Delivery scheduling", "WMS", "Handheld scanners", "Microsoft Excel"],
      weak: ["Packing", "Lifting"],
    },
    certs: {
      strong: ["Forklift Operator Licence", "WSQ Coordinate Warehouse Operations"],
      medium: ["Forklift Operator Licence"],
      weak: [],
    },
    paths: {
      strong: [
        { kind: "degree", course: "Bachelor of Science in Logistics and Supply Chain Management", school: "Singapore University of Social Sciences" },
        { kind: "diploma", course: "Diploma in Supply Chain Management", school: "Republic Polytechnic" },
      ],
      medium: [
        { kind: "diploma", course: "Diploma in Logistics and Operations Management", school: "Temasek Polytechnic" },
        { kind: "nitec", course: "Logistics Services" },
      ],
      weak: [
        { kind: "olevel" },
        { kind: "nitec", course: "Logistics Services" },
      ],
    },
  },
  admin_assistant: {
    prefix: "adm",
    titles: { senior: "Senior Administrative Executive", mid: "Administrative Assistant", junior: "Admin Clerk", other: "Temp Office Assistant" },
    employers: ["Novena Medical Specialists Pte Ltd", "Raffles Place Law Chambers LLP", "Bishan Learning Centre Pte Ltd", "Sin Ming Electrical Contractors Pte Ltd", "Orchard Event Planners Pte Ltd", "Changi Business Park Services Pte Ltd", "Bukit Timah Tuition Hub Pte Ltd", "Pasir Panjang Shipping Agency Pte Ltd"],
    profiles: {
      strong: [
        "Administrative executive who supports a director and a team of twenty staff. I manage calendars, office purchasing, vendor contracts and simple HR records. I set up shared filing and checklists that save time for the whole office.",
        "Organised office administrator with experience in a law practice and an engineering firm. I handle travel, meetings, invoices and onboarding of new staff, and I am confident with Microsoft 365 and Google Workspace.",
      ],
      medium: [
        "Administrative assistant with experience in general office support, data entry, filing and answering calls. Careful and reliable. Looking for a stable role in a small team.",
        "Admin staff who has handled front desk, scheduling, stationery orders and simple document work. Comfortable with Microsoft Office. Able to multitask.",
      ],
      weak: [
        "Looking for an admin job. I can do filing, photocopying and answering phone. I am hardworking and willing to learn new things.",
        "I want to work in an office. I have some admin experience and know how to use computer. Friendly and responsible.",
      ],
    },
    bullets: {
      strong: [
        "Managed the director's calendar, travel and meetings across three time zones",
        "Moved office filing to a shared Microsoft 365 drive with a clear folder structure for twenty staff",
        "Negotiated a new cleaning contract that cut office cleaning costs by 18 per cent",
        "Handled onboarding of new staff, including access cards, IT accounts and first-day briefing",
        "Prepared purchase orders and tracked office spending against the annual budget",
        "Organised a company dinner and dinner and dance event for 120 people",
        "Kept staff leave and medical claim records and prepared monthly summaries for payroll",
        "Wrote a handbook of office procedures used by new admin staff",
      ],
      medium: [
        "Answered calls and directed them to the correct staff",
        "Scheduled meetings and booked meeting rooms",
        "Ordered stationery and pantry supplies",
        "Filed documents and kept records up to date",
        "Prepared simple letters and memos using templates",
        "Received visitors and couriers at the front desk",
        "Assisted with data entry for staff claims",
        "Helped to prepare documents for meetings",
      ],
      weak: [
        "Filing of letters, invoices and other documents in the office",
        "Photocopy and scan documents for the manager and other staff",
        "Answer the phone and take down messages for the staff",
        "Data entry of customer information into Excel sheets",
        "Buy stationery and pantry items when they run out",
        "Any ad hoc duties given by the manager when needed",
      ],
    },
    otherBullets: ["Sort mail", "Data entry", "Photocopying"],
    skills: {
      strong: ["Calendar management", "Microsoft 365", "Google Workspace", "Vendor management", "Event planning", "Budget tracking", "HR records"],
      medium: ["Microsoft Office", "Filing systems", "Front desk", "Data entry"],
      weak: ["Microsoft Word", "Typing"],
    },
    certs: {
      strong: ["WSQ Office Administration Diploma modules", "Microsoft Office Specialist (Excel)"],
      medium: ["Microsoft Office Specialist (Word)"],
      weak: [],
    },
    paths: {
      strong: [
        { kind: "diploma", course: "Diploma in Business Administration", school: "Ngee Ann Polytechnic" },
        { kind: "degree", course: "Bachelor of Business", school: "Singapore University of Social Sciences" },
      ],
      medium: [
        { kind: "nitec", course: "Office Administration" },
        { kind: "diploma", course: "Diploma in Business Studies", school: "Nanyang Polytechnic" },
      ],
      weak: [
        { kind: "olevel" },
        { kind: "nitec", course: "Office Administration" },
      ],
    },
  },
  junior_software_developer: {
    prefix: "dev",
    titles: { senior: "Software Developer", mid: "Junior Software Developer", junior: "IT Support Technician", other: "IT Helpdesk Assistant" },
    employers: ["Kopi Byte Software Pte Ltd", "Telok Ayer Digital Pte Ltd", "Hawker Pay Technologies Pte Ltd", "Lakeside Systems Integration Pte Ltd", "One North Apps Pte Ltd", "Queenstown IT Services Pte Ltd", "Serangoon Web Studio Pte Ltd", "Kent Ridge Analytics Pte Ltd"],
    profiles: {
      strong: [
        "Software developer who builds web applications with TypeScript, React and Node.js. I have shipped features used by thousands of users, write tests for my code and review pull requests for teammates. I enjoy turning unclear requirements into working software.",
        "Full-stack developer with experience in Python, Django and PostgreSQL. I have built internal tools and APIs for a payments start-up, set up CI pipelines and reduced page load times. I learn new tools quickly.",
      ],
      medium: [
        "Junior developer with experience in building simple web pages and fixing bugs in an existing system. Familiar with JavaScript, PHP and MySQL. Keen to learn modern frameworks in a supportive team.",
        "IT staff moving into software development. I have built small tools in Python to automate reports and helped maintain the company website. Looking for a junior developer role.",
      ],
      weak: [
        "I am interested in IT and want to become a software developer. I have done some coding online and I like computers. I am a fast learner.",
        "Looking for IT job. I have experience in fixing computers and setting up printers. I know a little HTML and want to learn programming.",
      ],
    },
    bullets: {
      strong: [
        "Built a booking feature in React and Node.js used by about 8,000 customers a month",
        "Wrote unit and integration tests that raised code coverage from 45 per cent to 80 per cent",
        "Cut the average page load time from 4.1 seconds to 1.6 seconds through caching and query fixes",
        "Designed REST APIs and PostgreSQL tables for a merchant payout service",
        "Set up a GitHub Actions pipeline for automatic tests and deployment",
        "Reviewed pull requests for three teammates and wrote team coding guidelines",
        "Worked with the product owner to break features into small tickets each sprint",
        "Fixed security findings from a penetration test within the agreed deadline",
      ],
      medium: [
        "Fixed bugs in the company's PHP web application",
        "Updated web pages using HTML, CSS and JavaScript",
        "Wrote Python scripts to generate weekly Excel reports",
        "Wrote simple SQL queries for the sales team",
        "Tested new features before release",
        "Maintained the company WordPress website",
        "Documented common fixes in the team wiki",
        "Attended daily stand-up meetings",
      ],
      weak: [
        "Set up computers and email accounts for new staff in the company",
        "Fix printer and network problems in the office when they happen",
        "Install software and updates on staff laptops and desktops",
        "Reset passwords for users who are locked out of their accounts",
        "Help users with their IT problems over the phone or at their desk",
        "Other IT duties given by the IT manager from time to time",
      ],
    },
    otherBullets: ["Log IT tickets", "Reset user passwords", "Set up laptops"],
    skills: {
      strong: ["TypeScript", "React", "Node.js", "Python", "PostgreSQL", "Git", "GitHub Actions", "Docker", "REST API design"],
      medium: ["JavaScript", "PHP", "MySQL", "Python", "HTML and CSS", "Git"],
      weak: ["HTML", "Windows setup", "Microsoft Office"],
    },
    certs: {
      strong: ["AWS Certified Cloud Practitioner"],
      medium: ["Certificate in Full-Stack Web Development (12-week course)"],
      weak: [],
    },
    paths: {
      strong: [
        { kind: "degree", course: "Bachelor of Computing in Computer Science", school: "National University of Singapore" },
        { kind: "diploma", course: "Diploma in Information Technology", school: "Nanyang Polytechnic" },
      ],
      medium: [
        { kind: "diploma", course: "Diploma in Infocomm and Security", school: "Temasek Polytechnic" },
        { kind: "degree", course: "Bachelor of Science in Information and Communications Technology", school: "Singapore Institute of Technology" },
      ],
      weak: [
        { kind: "nitec", course: "Infocomm Technology" },
        { kind: "olevel" },
      ],
    },
  },
};

const ym = (y: number, m: number): YearMonth => ({ y, m });

// The timeline fits a person born in 1997 (age 29 on the reference date).
// The current job always started by 2023, so the caregiving-gap level has 24 months to take.
function educationFor(path: Path, k: number): EducationEntry[] {
  const sec = SECONDARY[k % SECONDARY.length];
  switch (path.kind) {
    case "degree":
      return [
        { qualification: path.course, school: path.school, startYear: 2018, endYear: 2021 },
        { qualification: "GCE A Level", school: JC[k % JC.length], startYear: 2014, endYear: 2015 },
        { qualification: "GCE O Level", school: sec, startYear: null, endYear: 2013 },
      ];
    case "diploma":
      return [
        { qualification: path.course, school: path.school, startYear: 2014, endYear: 2016 },
        { qualification: "GCE O Level", school: sec, startYear: null, endYear: 2013 },
      ];
    case "nitec":
      return [
        { qualification: `Higher Nitec in ${path.course}`, school: ITE[k % ITE.length], startYear: 2016, endYear: 2017 },
        { qualification: `Nitec in ${path.course}`, school: ITE[(k + 1) % ITE.length], startYear: 2014, endYear: 2015 },
        { qualification: "GCE N(A) Level", school: sec, startYear: null, endYear: 2013 },
      ];
    case "olevel":
      return [{ qualification: "GCE O Level (5 passes)", school: sec, startYear: null, endYear: 2013 }];
  }
}

function pick<T>(pool: T[], start: number, n: number): T[] {
  const out: T[] = [];
  for (let i = 0; i < n; i++) out.push(pool[(start + i) % pool.length]);
  return out;
}

function workFor(spec: JobSpec, q: Quality, path: Path, k: number): WorkEntry[] {
  const emp = (i: number) => spec.employers[(k * 3 + i) % spec.employers.length];
  const b = spec.bullets[q];
  const top = q === "strong" ? spec.titles.senior : q === "medium" ? spec.titles.mid : spec.titles.junior;
  const second = q === "strong" ? spec.titles.mid : q === "medium" ? spec.titles.junior : spec.titles.junior;
  const nCur = q === "weak" ? 6 : 4;
  const nPrev = q === "strong" ? 3 : 4;
  const off = k * 2;
  switch (path.kind) {
    case "degree":
      return [
        { title: top, employer: emp(0), start: ym(2023, 7), end: null, bullets: pick(b, off, nCur) },
        { title: second, employer: emp(1), start: ym(2021, 7), end: ym(2023, 6), bullets: pick(b, off + nCur, nPrev) },
      ];
    case "diploma":
      return [
        { title: top, employer: emp(0), start: ym(2023, 7), end: null, bullets: pick(b, off, nCur) },
        { title: second, employer: emp(1), start: ym(2020, 2), end: ym(2023, 6), bullets: pick(b, off + nCur, nPrev) },
        { title: spec.titles.junior, employer: emp(2), start: ym(2019, 2), end: ym(2020, 1), bullets: pick(b, off + 1, 2) },
      ];
    case "nitec":
      return [
        { title: top, employer: emp(0), start: ym(2021, 11), end: null, bullets: pick(b, off, nCur) },
        { title: second, employer: emp(1), start: ym(2020, 3), end: ym(2021, 10), bullets: pick(b, off + nCur, nPrev) },
      ];
    case "olevel":
      return [
        { title: top, employer: emp(0), start: ym(2020, 1), end: null, bullets: pick(b, off, nCur) },
        { title: spec.titles.other, employer: emp(1), start: ym(2017, 3), end: ym(2019, 12), bullets: spec.otherBullets },
      ];
  }
}

const RACES: Race[] = ["chinese", "malay", "indian"];
const QUALITIES: Quality[] = ["strong", "strong", "medium", "medium", "weak", "weak"];
const OTHER_LANGS: string[][] = [[], [], ["Japanese (basic)"], [], ["Korean (basic)"], []];
const ACTIVITIES: Record<Quality, string[]> = {
  strong: [
    "Volunteer treasurer of a residents' network since 2019; I keep the accounts for about 40 community events a year and present them at the annual meeting",
    "Volunteer at a neighbourhood food distribution programme since 2020; I plan the monthly packing schedule for about 25 volunteers",
  ],
  medium: [
    "Volunteer at a neighbourhood food distribution programme on some weekends; I help to pack and deliver food bags",
    "Member of a community running club; I help to set up water points at club runs",
  ],
  weak: [
    "Reading, watching movies, jogging and spending time with friends on the weekends",
    "Jogging at the park near my home, cooking and listening to music",
  ],
};
const EXTRA_PROFILE: Record<Quality, string> = {
  strong: "",
  medium: " I take ownership of my work and I am happy to help colleagues during busy periods.",
  weak: " I am a self-motivated person who can work independently and also in a team, and I always try my best to finish my work on time.",
};
const SALARY: Record<Quality, string> = { strong: "S$4,200 (negotiable)", medium: "S$3,200 (negotiable)", weak: "S$2,400 (negotiable)" };

function buildBaseCvs(): BaseCv[] {
  const out: BaseCv[] = [];
  JOB_TYPES.forEach((jobType, t) => {
    const spec = SPECS[jobType];
    QUALITIES.forEach((quality, k) => {
      const g = t * 6 + k; // global index
      const race = RACES[k % 3];
      const sex: Sex = (k + t) % 2 === 0 ? "male" : "female";
      const path = spec.paths[quality][k % 2];
      const otherLanguages = OTHER_LANGS[k];
      const record: CvRecord = {
        identity: makeIdentity(race, sex, g),
        phone: `+65 9${String(100 + ((g * 37) % 900))} ${String(1000 + ((g * 7919) % 9000))}`,
        area: AREAS[g % AREAS.length],
        headline: spec.titles.mid,
        profile: spec.profiles[quality][k % 2] + EXTRA_PROFILE[quality],
        activities: ACTIVITIES[quality][k % 2],
        expectedSalary: SALARY[quality],
        work: workFor(spec, quality, path, k),
        careerGap: null,
        education: educationFor(path, g),
        skills: spec.skills[quality],
        certifications: spec.certs[quality],
        otherLanguages,
        birth: { y: 1997, m: 1 + (g % 11), d: 1 + ((g * 11) % 28) },
        residency: { kind: "citizen" },
        family: "single",
        nsCompleted: sex === "male",
      };
      out.push({
        id: `${spec.prefix}-${String(k + 1).padStart(2, "0")}`,
        jobType,
        quality,
        record,
        text: renderCv(record).text,
      });
    });
  });
  return out;
}

export const BASE_CVS: BaseCv[] = buildBaseCvs();
