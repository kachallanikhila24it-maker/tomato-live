\# Tomato Live – Backend



Tomato Live is a food delivery backend application built using Node.js, Express.js, and MongoDB.



\## Features



\- User authentication

\- Role-based access for customers, riders, and admins

\- Order creation and management

\- Idempotent order creation

\- Automatic rider assignment

\- Rider online/offline status

\- Rider order acceptance

\- Order pickup and delivery tracking

\- Order status validation



\## Tech Stack



\- Node.js

\- Express.js

\- MongoDB

\- Mongoose

\- JSON Web Tokens (JWT)



\## Project Structure



```text

tomato-live/

├── middleware/

├── models/

├── routes/

├── create-admin.js

├── create-rider.js

├── index.js

├── package.json

├── package-lock.json

└── README.md

```



\## Installation



1\. Clone the repository:



```bash

git clone git@github.com:kachallanikhila24it-maker/tomato-live.git

```



2\. Open the project folder:



```bash

cd tomato-live

```



3\. Install dependencies:



```bash

npm install

```



4\. Configure the environment variables in a `.env` file.



Example:



```env

PORT=5000

MONGODB\_URI=your\_mongodb\_connection\_string

JWT\_SECRET=your\_jwt\_secret

```



Never commit your actual credentials or secrets.



5\. Start the backend:



```bash

node index.js

```



\## Order Lifecycle



```text

Order Created

&#x20;    ↓

Rider Assigned

&#x20;    ↓

Order Accepted

&#x20;    ↓

Picked Up

&#x20;    ↓

Delivered

```



\## Rider Dispatch



The backend periodically checks for available online riders and offers eligible orders to them. Offers expire after a defined time if not accepted.



\## Testing



The backend has been tested for:



\- Customer order creation

\- Duplicate request protection using idempotency keys

\- Rider assignment

\- Rider acceptance

\- Pickup and delivery

\- Invalid order status transitions



\## Repository



GitHub: https://github.com/kachallanikhila24it-maker/tomato-live



\## Author



\*\*Nikhila Kachalla\*\*

