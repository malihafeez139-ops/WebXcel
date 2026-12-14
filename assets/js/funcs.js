/* Function catalogue for Insert Function dialog, autocomplete and signature tooltips.  name|category|signature|description */
(function () {
const RAW = `SUM|Math|number1, [number2], ...|Adds all the numbers in the arguments or ranges
AVERAGE|Statistical|number1, [number2], ...|Average (arithmetic mean) of the numbers
MIN|Statistical|number1, [number2], ...|Smallest number in the set
MAX|Statistical|number1, [number2], ...|Largest number in the set
COUNT|Statistical|value1, [value2], ...|Counts cells that contain numbers
COUNTA|Statistical|value1, [value2], ...|Counts cells that are not empty
COUNTBLANK|Statistical|range|Counts empty cells in a range
PRODUCT|Math|number1, [number2], ...|Multiplies all the numbers
SUMPRODUCT|Math|array1, [array2], ...|Sum of the products of corresponding array items
SUMSQ|Math|number1, [number2], ...|Sum of the squares
SUBTOTAL|Math|function_num, ref1, ...|Subtotal (1=AVERAGE,2=COUNT,4=MAX,5=MIN,9=SUM...)
ABS|Math|number|Absolute value
SQRT|Math|number|Square root
POWER|Math|number, power|Number raised to a power
EXP|Math|number|e raised to a power
LN|Math|number|Natural logarithm
LOG|Math|number, [base]|Logarithm to a given base (default 10)
LOG10|Math|number|Base-10 logarithm
PI|Math||The value of pi
SIN|Math|angle|Sine of an angle (radians)
COS|Math|angle|Cosine of an angle (radians)
TAN|Math|angle|Tangent of an angle (radians)
ASIN|Math|number|Arcsine
ACOS|Math|number|Arccosine
ATAN|Math|number|Arctangent
ATAN2|Math|x, y|Arctangent from x and y coordinates
SINH|Math|number|Hyperbolic sine
COSH|Math|number|Hyperbolic cosine
TANH|Math|number|Hyperbolic tangent
DEGREES|Math|angle|Converts radians to degrees
RADIANS|Math|angle|Converts degrees to radians
ROUND|Math|number, digits|Rounds to a number of digits
ROUNDUP|Math|number, digits|Rounds away from zero
ROUNDDOWN|Math|number, digits|Rounds toward zero
TRUNC|Math|number, [digits]|Truncates to an integer / digits
INT|Math|number|Rounds down to the nearest integer
MOD|Math|number, divisor|Remainder after division
QUOTIENT|Math|numerator, denominator|Integer portion of a division
SIGN|Math|number|Sign of a number (-1, 0, 1)
CEILING|Math|number, [significance]|Rounds up to a multiple of significance
FLOOR|Math|number, [significance]|Rounds down to a multiple of significance
MROUND|Math|number, multiple|Rounds to the nearest multiple
EVEN|Math|number|Rounds up to the nearest even integer
ODD|Math|number|Rounds up to the nearest odd integer
RAND|Math||Random number between 0 and 1
RANDBETWEEN|Math|bottom, top|Random integer between two numbers
FACT|Math|number|Factorial
COMBIN|Math|number, chosen|Number of combinations
PERMUT|Math|number, chosen|Number of permutations
GCD|Math|number1, [number2], ...|Greatest common divisor
LCM|Math|number1, [number2], ...|Least common multiple
MEDIAN|Statistical|number1, [number2], ...|Middle value of the numbers
MODE|Statistical|number1, [number2], ...|Most frequently occurring value
VAR|Statistical|number1, ...|Sample variance
VAR.S|Statistical|number1, ...|Sample variance
VAR.P|Statistical|number1, ...|Population variance
STDEV|Statistical|number1, ...|Sample standard deviation
STDEV.S|Statistical|number1, ...|Sample standard deviation
STDEV.P|Statistical|number1, ...|Population standard deviation
LARGE|Statistical|array, k|k-th largest value
SMALL|Statistical|array, k|k-th smallest value
RANK|Statistical|number, ref, [order]|Rank of a number in a list
PERCENTILE|Statistical|array, k|k-th percentile (0-1)
QUARTILE|Statistical|array, quart|Quartile of a data set
AVEDEV|Statistical|number1, ...|Average absolute deviation
GEOMEAN|Statistical|number1, ...|Geometric mean
CORREL|Statistical|array1, array2|Correlation coefficient
SLOPE|Statistical|known_y's, known_x's|Slope of the regression line
INTERCEPT|Statistical|known_y's, known_x's|Intercept of the regression line
FORECAST|Statistical|x, known_y's, known_x's|Predicts a value along a linear trend
RSQ|Statistical|known_y's, known_x's|R-squared of the regression
NORM.DIST|Statistical|x, mean, std_dev, cumulative|Normal distribution
STANDARDIZE|Statistical|x, mean, std_dev|Normalised value
COUNTIF|Statistical|range, criteria|Counts cells meeting a condition
COUNTIFS|Statistical|range1, criteria1, ...|Counts cells meeting several conditions
SUMIF|Math|range, criteria, [sum_range]|Adds cells meeting a condition
SUMIFS|Math|sum_range, range1, criteria1, ...|Adds cells meeting several conditions
AVERAGEIF|Statistical|range, criteria, [avg_range]|Average of cells meeting a condition
AVERAGEIFS|Statistical|avg_range, range1, criteria1, ...|Average with several conditions
MAXIFS|Statistical|max_range, range1, criteria1, ...|Maximum with conditions
MINIFS|Statistical|min_range, range1, criteria1, ...|Minimum with conditions
IF|Logical|condition, value_if_true, [value_if_false]|Returns one value if true, another if false
IFS|Logical|cond1, value1, cond2, value2, ...|Checks several conditions in order
IFERROR|Logical|value, value_if_error|Returns a fallback if the value is an error
IFNA|Logical|value, value_if_na|Returns a fallback if the value is #N/A
AND|Logical|logical1, [logical2], ...|TRUE if all arguments are TRUE
OR|Logical|logical1, [logical2], ...|TRUE if any argument is TRUE
NOT|Logical|logical|Reverses TRUE / FALSE
XOR|Logical|logical1, ...|Exclusive OR
TRUE|Logical||Logical value TRUE
FALSE|Logical||Logical value FALSE
SWITCH|Logical|expression, value1, result1, ..., [default]|Matches a value against a list
CHOOSE|Lookup|index, value1, value2, ...|Picks a value by position
LEN|Text|text|Number of characters
LEFT|Text|text, [num_chars]|Leftmost characters
RIGHT|Text|text, [num_chars]|Rightmost characters
MID|Text|text, start, num_chars|Characters from the middle
UPPER|Text|text|Converts to uppercase
LOWER|Text|text|Converts to lowercase
PROPER|Text|text|Capitalises Each Word
TRIM|Text|text|Removes extra spaces
CLEAN|Text|text|Removes non-printable characters
CONCAT|Text|text1, [text2], ...|Joins text
CONCATENATE|Text|text1, [text2], ...|Joins text
TEXTJOIN|Text|delimiter, ignore_empty, text1, ...|Joins text with a delimiter
FIND|Text|find_text, within_text, [start]|Position of text (case-sensitive)
SEARCH|Text|find_text, within_text, [start]|Position of text (wildcards, not case-sensitive)
SUBSTITUTE|Text|text, old, new, [instance]|Replaces text
REPLACE|Text|old_text, start, num_chars, new_text|Replaces part of a text
REPT|Text|text, times|Repeats text
EXACT|Text|text1, text2|Case-sensitive comparison
CHAR|Text|number|Character from code
CODE|Text|text|Code of first character
VALUE|Text|text|Converts text to a number
TEXT|Text|value, format|Formats a number as text (e.g. "0.00", "yyyy-mm-dd")
REVERSE|Text|text|Reverses the characters
TEXTBEFORE|Text|text, delimiter|Text before a delimiter
TEXTAFTER|Text|text, delimiter|Text after a delimiter
TODAY|Date & Time||Current date
NOW|Date & Time||Current date and time
DATE|Date & Time|year, month, day|Builds a date
TIME|Date & Time|hour, minute, second|Builds a time
YEAR|Date & Time|serial|Year of a date
MONTH|Date & Time|serial|Month of a date
DAY|Date & Time|serial|Day of a date
HOUR|Date & Time|serial|Hour of a time
MINUTE|Date & Time|serial|Minute of a time
SECOND|Date & Time|serial|Second of a time
WEEKDAY|Date & Time|serial, [type]|Day of the week
WEEKNUM|Date & Time|serial|Week number of the year
DAYS|Date & Time|end_date, start_date|Days between two dates
EDATE|Date & Time|start_date, months|Date a number of months away
EOMONTH|Date & Time|start_date, months|Last day of a month
DATEVALUE|Date & Time|text|Converts text to a date
TIMEVALUE|Date & Time|text|Converts text to a time
DATEDIF|Date & Time|start, end, unit ("Y","M","D","YM")|Difference between dates
NETWORKDAYS|Date & Time|start, end|Working days between two dates
WORKDAY|Date & Time|start, days|Date after a number of working days
YEARFRAC|Date & Time|start, end|Fraction of a year between two dates
VLOOKUP|Lookup|lookup_value, table, col_index, [exact_match]|Looks up a value in the first column
HLOOKUP|Lookup|lookup_value, table, row_index, [exact_match]|Looks up a value in the first row
XLOOKUP|Lookup|lookup, lookup_array, return_array, [if_not_found], [], [mode]|Modern lookup
LOOKUP|Lookup|lookup_value, lookup_vector, [result_vector]|Vector lookup
MATCH|Lookup|lookup_value, lookup_array, [match_type]|Position of a value
XMATCH|Lookup|lookup_value, lookup_array|Position of a value (exact)
INDEX|Lookup|array, row, [column]|Value at a position
OFFSET|Lookup|reference, rows, cols, [height], [width]|Reference offset from a cell
INDIRECT|Lookup|ref_text|Reference from text
ROW|Lookup|[reference]|Row number
COLUMN|Lookup|[reference]|Column number
ROWS|Lookup|array|Number of rows
COLUMNS|Lookup|array|Number of columns
ADDRESS|Lookup|row, column, [abs], [a1], [sheet]|Cell address as text
TRANSPOSE|Lookup|array|Swaps rows and columns
UNIQUE|Lookup|array|Unique values
SORT|Lookup|array, [col], [order]|Sorted array
SEQUENCE|Lookup|rows, [cols], [start], [step]|Sequence of numbers
ISNUMBER|Information|value|TRUE if a number
ISTEXT|Information|value|TRUE if text
ISBLANK|Information|value|TRUE if empty
ISERROR|Information|value|TRUE if any error
ISERR|Information|value|TRUE if error other than #N/A
ISNA|Information|value|TRUE if #N/A
ISLOGICAL|Information|value|TRUE if TRUE/FALSE
ISEVEN|Information|number|TRUE if even
ISODD|Information|number|TRUE if odd
ISNONTEXT|Information|value|TRUE if not text
NA|Information||Returns #N/A
N|Information|value|Converts to a number
T|Information|value|Returns text only
TYPE|Information|value|Type of a value
FORMULATEXT|Information|reference|Shows the formula as text
ISFORMULA|Information|reference|TRUE if a formula
PMT|Financial|rate, nper, pv, [fv], [type]|Loan payment per period
FV|Financial|rate, nper, pmt, [pv], [type]|Future value
PV|Financial|rate, nper, pmt, [fv], [type]|Present value
NPER|Financial|rate, pmt, pv, [fv]|Number of periods
RATE|Financial|nper, pmt, pv, [fv]|Interest rate per period
NPV|Financial|rate, value1, ...|Net present value
IRR|Financial|values, [guess]|Internal rate of return
SLN|Financial|cost, salvage, life|Straight-line depreciation
DB|Financial|cost, salvage, life, period|Declining-balance depreciation
IPMT|Financial|rate, per, nper, pv|Interest part of a payment
PPMT|Financial|rate, per, nper, pv|Principal part of a payment
CONVERT|Engineering|number, from, to|Converts units (m, km, ft, kg, C, F...)
BIN2DEC|Engineering|text|Binary to decimal
DEC2BIN|Engineering|number|Decimal to binary
HEX2DEC|Engineering|text|Hex to decimal
DEC2HEX|Engineering|number|Decimal to hex
ROMAN|Math|number|Roman numeral
BITAND|Engineering|a, b|Bitwise AND
BITOR|Engineering|a, b|Bitwise OR
BITXOR|Engineering|a, b|Bitwise XOR
HYPERLINK|Lookup|link, [friendly_name]|Clickable link
IMAGE|Lookup|url|Show a picture from a web address inside the cell
SPARKLINE|Lookup|data, ["line"|"column"|"winloss"]|Mini chart inside a cell`;
const CATS = [], FN = {};
RAW.split('\n').forEach(l => { const [n, c, s, d] = l.split('|'); FN[n] = { name: n, cat: c, sig: s || '', desc: d || '' }; if (!CATS.includes(c)) CATS.push(c); });
if (window.XL) XL.FUNC_NAMES.forEach(n => { if (!FN[n]) FN[n] = { name: n, cat: 'Other', sig: '...', desc: 'Built-in function' }; });
window.WX = window.WX || {};
WX.FN = FN; WX.FN_CATS = ['Most used', ...CATS.sort(), 'All'];
WX.FN_TOP = ['SUM', 'AVERAGE', 'IF', 'COUNT', 'VLOOKUP', 'XLOOKUP', 'MAX', 'MIN', 'SUMIF', 'COUNTIF', 'ROUND', 'CONCAT', 'TEXT', 'IFERROR', 'TODAY', 'INDEX', 'MATCH'];
})();
