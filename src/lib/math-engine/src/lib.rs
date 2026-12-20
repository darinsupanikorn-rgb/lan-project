/// Pure arithmetic core. op: 0 add, 1 subtract, 2 multiply, 3 exact divide.
/// Inputs in the app are positive integer operands bounded below 100,000.
#[no_mangle]
pub extern "C" fn calc(op: u32, a: u32, b: u32) -> u32 {
    match op {
        0 => a + b,
        1 => a - b,
        2 => a * b,
        3 => a / b,
        _ => 0,
    }
}

#[cfg(test)]
mod tests {
    use super::calc;
    #[test]
    fn arithmetic_operations() {
        assert_eq!(calc(0, 17, 8), 25);
        assert_eq!(calc(1, 17, 8), 9);
        assert_eq!(calc(2, 17, 8), 136);
        assert_eq!(calc(3, 144, 12), 12);
    }
}
