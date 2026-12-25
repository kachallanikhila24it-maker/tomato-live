\# Tomato Live – API Documentation



\## 1. Overview



Tomato Live is a food delivery backend built using Node.js, Express.js and MongoDB.



The API supports customer authentication, order management, automatic rider dispatch, rider assignment, delivery status updates and location tracking.



\## 2. Base URLs



Authentication:

`http://localhost:5001/api/auth`



Orders:

`http://localhost:5001/api/orders`



Replace port 5001 with the port configured in your environment.



\## 3. Authentication



Protected endpoints require a JWT token.



Header:



```http

Authorization: Bearer YOUR\_JWT\_TOKEN

```



\### Register Customer



\*\*POST\*\* `/api/auth/register`



Request:



```json

{

&#x20; "name": "Test Customer",

&#x20; "email": "customer@example.com",

&#x20; "password": "your\_password"

}

```



Success: `201 Created`



\### Login



\*\*POST\*\* `/api/auth/login`



Request:



```json

{

&#x20; "email": "customer@example.com",

&#x20; "password": "your\_password"

}

```



Success response:



```json

{

&#x20; "message": "Login successful",

&#x20; "token": "JWT\_TOKEN"

}

```



Token expiry: 1 hour.



\### Update Rider Availability



\*\*PATCH\*\* `/api/auth/rider/availability`



Authentication: Rider



Request:



```json

{

&#x20; "isOnline": true

}

```



Success response:



```json

{

&#x20; "message": "Availability updated",

&#x20; "isOnline": true

}

```



\## 4. Order APIs



\### Check Order Route Health



\*\*GET\*\* `/api/orders/health`



Public endpoint.



\### Create Order



\*\*POST\*\* `/api/orders/`



Authentication: Customer



Required header:



```http

Idempotency-Key: unique-request-key

```



Request:



```json

{

&#x20; "items": \[

&#x20;   {

&#x20;     "name": "Pizza",

&#x20;     "quantity": 2,

&#x20;     "price": 250

&#x20;   }

&#x20; ]

}

```



Success: `201 Created`



Duplicate requests with the same key and same items return the existing order.



Reusing a key with different items returns `409 Conflict`.



\### Get Customer Orders



\*\*GET\*\* `/api/orders/`



Authentication: Customer



Returns the authenticated customer's orders, newest first.



\### Get Order by ID



\*\*GET\*\* `/api/orders/:id`



Authentication: Customer



Returns the specified order belonging to the authenticated customer.



\### Get Rider Orders



\*\*GET\*\* `/api/orders/rider`



Authentication: Rider



Returns orders assigned to the authenticated rider.



\### Get Available Rider Offers



\*\*GET\*\* `/api/orders/offers`



Authentication: Rider



Returns active offers addressed to the authenticated rider.



\### Assign Rider Manually



\*\*PATCH\*\* `/api/orders/:id/assign`



Authentication: Admin



Request:



```json

{

&#x20; "riderId": "VALID\_RIDER\_ID"

}

```



Assigns an online rider to an available order.



\### Create Rider Offer



\*\*POST\*\* `/api/orders/:id/offer`



Authentication: Admin



Request:



```json

{

&#x20; "riderId": "VALID\_RIDER\_ID"

}

```



Creates an offer for an online rider.



Offer validity: 30 seconds.



\### Accept Order Offer



\*\*PATCH\*\* `/api/orders/:id/accept`



Authentication: Rider



The authenticated rider must be online and have an active offer for the order.



Success: Returns the updated order.



\### Update Order Status



\*\*PATCH\*\* `/api/orders/:id/status`



Authentication: Rider



Pickup request:



```json

{

&#x20; "status": "picked\_up"

}

```



Delivery request:



```json

{

&#x20; "status": "delivered"

}

```



Only valid status transitions are accepted:



\- assigned → picked\_up

\- picked\_up → delivered



Invalid transitions return `409 Conflict`.



\### Update Rider Location



\*\*PATCH\*\* `/api/orders/:id/location`



Authentication: Rider



Request:



```json

{

&#x20; "latitude": 17.6868,

&#x20; "longitude": 83.2185,

&#x20; "etaMinutes": 12

}

```



Coordinates must be valid latitude and longitude values.



ETA is optional and must be a non-negative integer.



Location updates are accepted only for orders assigned to the authenticated rider that are currently assigned or picked up.



\## 5. Automatic Rider Dispatch



The backend includes an automatic dispatch worker.



\- Runs every 5 seconds.

\- Finds orders awaiting rider assignment.

\- Selects an online rider who has not previously received that order's offer.

\- Sends an offer to the selected rider.

\- Offers expire after 30 seconds.

\- Expired offers can be reassigned to another eligible rider.



\## 6. Order Lifecycle



```text

Order Created

&#x20;    |

&#x20;    v

Rider Offer Created

&#x20;    |

&#x20;    v

Rider Accepts Offer

&#x20;    |

&#x20;    v

Assigned

&#x20;    |

&#x20;    v

Picked Up

&#x20;    |

&#x20;    v

Delivered

```



\## 7. HTTP Status Codes



| Code | Meaning |

|---|---|

| 200 | Successful request |

| 201 | Resource created |

| 400 | Invalid request |

| 401 | Authentication failed |

| 403 | Insufficient role permissions |

| 404 | Resource not found |

| 409 | Conflict or invalid state transition |

| 500 | Internal server error |



\## 8. Security



\- Password hashing using bcrypt.

\- JWT-based authentication.

\- Role-based access control.

\- Request validation.

\- Idempotency protection for order creation.

\- Protected rider operations.



\## 9. Technology Stack



\- Node.js

\- Express.js

\- MongoDB

\- Mongoose

\- JSON Web Tokens

\- bcryptjs



\## 10. Repository



GitHub: https://github.com/kachallanikhila24it-maker/tomato-live





